import { db } from "../../config/database.js"

export type OperatorAnalytics = {
  totalAppointments: number
  completedConsultations: number
  totalRevenue: number
  avgRating: number
  ratingCount: number
  monthly: Array<{ month: string; appointments: number; revenue: number }>
  statusBreakdown: Array<{ status: string; count: number }>
}

function monthKey(value: Date | string | undefined) {
  if (!value) return ""
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}

export async function getOperatorAnalytics(doctorId: string): Promise<OperatorAnalytics> {
  // $match + $group + $project: total appointments, completed consultations and revenue
  const [summary] = await db
    .collection("bookings")
    .aggregate<{
      _id: null
      totalAppointments: number
      completedConsultations: number
      totalRevenue: number
    }>([
      { $match: { doctorId } },
      {
        $group: {
          _id: null,
          totalAppointments: { $sum: 1 },
          completedConsultations: {
            $sum: { $cond: [{ $eq: ["$bookingStatus", "completed"] }, 1, 0] },
          },
          totalRevenue: {
            $sum: {
              $cond: [{ $eq: ["$paymentStatus", "paid"] }, { $ifNull: ["$amount", 0] }, 0],
            },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalAppointments: 1,
          completedConsultations: 1,
          totalRevenue: 1,
        },
      },
    ])
    .toArray()

  // Monthly appointment volume + revenue per month (last 6 months from data)
  const monthlyDocs = await db
    .collection("bookings")
    .aggregate<{
      _id: string
      appointments: number
      revenue: number
    }>([
      { $match: { doctorId } },
      {
        $group: {
          _id: { $substr: [{ $toString: "$createdAt" }, 0, 7] },
          appointments: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [{ $eq: ["$paymentStatus", "paid"] }, { $ifNull: ["$amount", 0] }, 0],
            },
          },
        },
      },
      { $project: { _id: 1, appointments: 1, revenue: 1 } },
      { $sort: { _id: 1 } },
    ])
    .toArray()

  // Patient ratings given to this doctor
  const [ratingDoc] = await db
    .collection("ratings")
    .aggregate<{ _id: null; avgRating: number; ratingCount: number }>([
      { $match: { doctorId } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: "$rating" },
          ratingCount: { $sum: 1 },
        },
      },
      { $project: { _id: 0, avgRating: 1, ratingCount: 1 } },
    ])
    .toArray()

  const statusDocs = await db
    .collection("bookings")
    .aggregate<{ _id: string; count: number }>([
      { $match: { doctorId } },
      { $group: { _id: "$bookingStatus", count: { $sum: 1 } } },
      { $project: { _id: 1, count: 1 } },
    ])
    .toArray()

  // Fallback for legacy records where createdAt is stored as string
  const monthly = monthlyDocs.map((doc) => ({
    month: doc._id || "unknown",
    appointments: Number(doc.appointments),
    revenue: Number(doc.revenue),
  }))

  if (monthly.length === 0) {
    const legacy = await db.collection("bookings").find({ doctorId }).toArray()
    const map = new Map<string, { appointments: number; revenue: number }>()
    for (const booking of legacy) {
      const key = monthKey(booking.createdAt as Date | string | undefined) || "unknown"
      const current = map.get(key) ?? { appointments: 0, revenue: 0 }
      current.appointments += 1
      if (booking.paymentStatus === "paid") current.revenue += Number(booking.amount ?? 0)
      map.set(key, current)
    }
    monthly.push(
      ...[...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, value]) => ({ month, ...value }))
    )
  }

  return {
    totalAppointments: Number(summary?.totalAppointments ?? 0),
    completedConsultations: Number(summary?.completedConsultations ?? 0),
    totalRevenue: Number(summary?.totalRevenue ?? 0),
    avgRating: Math.round(Number(ratingDoc?.avgRating ?? 0) * 10) / 10,
    ratingCount: Number(ratingDoc?.ratingCount ?? 0),
    monthly: monthly.slice(-6),
    statusBreakdown: statusDocs.map((doc) => ({
      status: String(doc._id ?? "unknown"),
      count: Number(doc.count),
    })),
  }
}
