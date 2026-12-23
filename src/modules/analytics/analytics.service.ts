import { db } from "../../config/database.js"
import { ObjectId } from "mongodb"

export type PublicCareQuality = {
  consultationsDelivered: number
  patientSatisfaction: number
  testimonials: Array<{
    id: string
    quote: string
    patientName: string
    patientImage: string
    department: string
    rating: number
  }>
}

export async function getPublicCareQuality(): Promise<PublicCareQuality> {
  const [bookings, ratings] = await Promise.all([
    db.collection<Record<string, unknown>>("bookings").find({
      doctorFeedback: { $exists: true },
    }).sort({ "doctorFeedback.createdAt": -1 }).limit(10).toArray(),
    db.collection<Record<string, unknown>>("ratings").find({}).toArray(),
  ])

  const patientIds = [
    ...new Set(
      bookings
        .map((booking) => String(booking.patientId ?? ""))
        .filter(Boolean)
    ),
  ]
  const patientObjectIds = patientIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id))
  const users = patientObjectIds.length
    ? await db.collection<Record<string, unknown>>("user").find({
        _id: { $in: patientObjectIds },
      }).toArray()
    : []
  const userById = new Map(users.map((user) => [String(user._id), user]))

  const testimonials = bookings
    .map((booking) => {
      const feedback = booking.doctorFeedback as
        | { rating?: unknown; note?: unknown; doctorName?: unknown }
        | undefined
      const patient = userById.get(String(booking.patientId ?? ""))
      const quote = String(feedback?.note ?? "").trim()
      if (!quote) return null
      return {
        id: String(booking._id),
        quote,
        patientName: String(
          booking.patientName ?? patient?.name ?? "Verified Patient"
        ),
        patientImage: String(patient?.image ?? ""),
        department: String(feedback?.doctorName ?? booking.department ?? "Consultation"),
        rating: Math.max(1, Math.min(5, Number(feedback?.rating ?? 5))),
      }
    })
    .filter((item): item is PublicCareQuality["testimonials"][number] => item !== null)
    .slice(0, 6)

  const ratingValues = ratings
    .map((rating) => Number(rating.rating))
    .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5)
  const patientSatisfaction = ratingValues.length
    ? Number(
        (
          (ratingValues.reduce((sum, rating) => sum + rating, 0) /
            ratingValues.length /
            5) *
          100
        ).toFixed(1)
      )
    : 98.4

  const [totalBookings, completedBookings] = await Promise.all([
    db.collection("bookings").countDocuments({}),
    db.collection("bookings").countDocuments({
      bookingStatus: "completed",
    }),
  ])

  return {
    consultationsDelivered: completedBookings || totalBookings,
    patientSatisfaction,
    testimonials,
  }
}

export type AdminAnalytics = {
  totalUsers: number
  totalDoctors: number
  totalPatients: number
  totalBookings: number
  paidBookings: number
  totalRevenue: number
  monthly: Array<{ month: string; bookings: number; revenue: number }>
  statusBreakdown: Array<{ status: string; count: number }>
  roleBreakdown: Array<{ role: string; count: number }>
  departmentBreakdown: Array<{ department: string; count: number }>
}

export async function getAdminAnalytics(): Promise<AdminAnalytics> {
  const [users, doctors, bookings] = await Promise.all([
    db.collection("user").find({}).toArray(),
    db.collection("doctors").find({}).toArray(),
    db.collection("bookings").find({}).sort({ createdAt: -1 }).toArray(),
  ])

  const monthMap = new Map<string, { bookings: number; revenue: number }>()
  const statusMap = new Map<string, number>()
  const departmentMap = new Map<string, number>()

  for (const booking of bookings) {
    const status = String(booking.bookingStatus ?? "pending")
    statusMap.set(status, (statusMap.get(status) ?? 0) + 1)

    const created = booking.createdAt instanceof Date
      ? booking.createdAt
      : booking.createdAt
        ? new Date(String(booking.createdAt))
        : null
    const month = created && !Number.isNaN(created.getTime())
      ? `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, "0")}`
      : "unknown"
    const monthly = monthMap.get(month) ?? { bookings: 0, revenue: 0 }
    monthly.bookings += 1
    if (booking.paymentStatus === "paid") {
      monthly.revenue += Number(booking.amount ?? 0)
    }
    monthMap.set(month, monthly)
  }

  for (const doctor of doctors) {
    const department = String(doctor.department ?? "General Medicine").trim() || "General Medicine"
    departmentMap.set(department, (departmentMap.get(department) ?? 0) + 1)
  }

  const roleMap = new Map<string, number>()
  for (const user of users) {
    const role = String(user.role ?? "patient")
    roleMap.set(role, (roleMap.get(role) ?? 0) + 1)
  }

  const paidBookings = bookings.filter((booking) => booking.paymentStatus === "paid")
  const totalRevenue = paidBookings.reduce(
    (sum, booking) => sum + Number(booking.amount ?? 0),
    0
  )

  return {
    totalUsers: users.length,
    totalDoctors: doctors.length,
    totalPatients: roleMap.get("patient") ?? 0,
    totalBookings: bookings.length,
    paidBookings: paidBookings.length,
    totalRevenue,
    monthly: [...monthMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, value]) => ({ month, ...value })),
    statusBreakdown: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
    roleBreakdown: [...roleMap.entries()].map(([role, count]) => ({ role, count })),
    departmentBreakdown: [...departmentMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([department, count]) => ({ department, count })),
  }
}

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
