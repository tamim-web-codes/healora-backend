import { ObjectId } from "mongodb"

import { db } from "../../config/database.js"

export type PatientAppointment = {
  id: string
  doctorId: string
  doctorName: string
  specialty: string
  clinicAffiliation: string
  date: string
  startTime: string
  endTime: string
  mode: string
  fee: number
  currency: string
  bookingStatus: string
  paymentStatus: string
  transactionId: string | null
  meetLink: string
  createdAt: string | null
}

export async function listPatientAppointments(
  patientId: string,
  options: { page: number; limit: number }
): Promise<{
  appointments: PatientAppointment[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}> {
  const collection = db.collection("bookings")
  const total = await collection.countDocuments({ patientId })
  const skip = (options.page - 1) * options.limit

  const bookings = await collection
    .find({ patientId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(options.limit)
    .toArray()

  if (bookings.length === 0) {
    return {
      appointments: [],
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    }
  }

  const doctorIds = [
    ...new Set(bookings.map((booking) => String(booking.doctorId))),
  ]
  const doctors = await db
    .collection("doctors")
    .find({ userId: { $in: doctorIds } })
    .toArray()
  const doctorById = new Map(
    doctors.map((doctor) => [String(doctor.userId), doctor])
  )

  const appointments = bookings.map((booking) => {
    const doctor = doctorById.get(String(booking.doctorId))
    return {
      id: booking._id.toString(),
      doctorId: String(booking.doctorId ?? ""),
      doctorName: String(booking.doctorName ?? ""),
      specialty: String(doctor?.department ?? ""),
      clinicAffiliation: String(doctor?.clinicAffiliation ?? ""),
      date: String(booking.date ?? ""),
      startTime: String(booking.startTime ?? ""),
      endTime: String(booking.endTime ?? ""),
      mode: String(booking.mode ?? "Online"),
      fee: Number(booking.amount ?? 0),
      currency: String(booking.currency ?? "bdt"),
      bookingStatus: String(booking.bookingStatus ?? "pending"),
      paymentStatus: String(booking.paymentStatus ?? "unpaid"),
      transactionId: booking.transactionId
        ? String(booking.transactionId)
        : booking.stripePaymentIntentId
          ? String(booking.stripePaymentIntentId)
          : null,
      meetLink: booking.meetLink
        ? String(booking.meetLink)
        : `https://meet.jit.si/CareSync-${booking._id.toString()}`,
      createdAt: booking.createdAt
        ? new Date(booking.createdAt).toISOString()
        : null,
    }
  })

  return {
    appointments,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  }
}

export async function cancelPatientAppointment(patientId: string, bookingId: string) {
  if (!ObjectId.isValid(bookingId)) {
    return { status: 404, body: { ok: false, message: "Appointment not found." } }
  }

  const booking = await db.collection("bookings").findOne({
    _id: new ObjectId(bookingId),
    patientId,
  })
  if (!booking) {
    return { status: 404, body: { ok: false, message: "Appointment not found." } }
  }
  if (String(booking.bookingStatus) === "cancelled") {
    return {
      status: 409,
      body: { ok: false, message: "This appointment is already cancelled." },
    }
  }

  const wasPaid = String(booking.paymentStatus) === "paid"

  await db.collection("bookings").updateOne(
    { _id: booking._id },
    {
      $set: {
        bookingStatus: "cancelled",
        paymentStatus: wasPaid ? "refund_requested" : "cancelled",
        updatedAt: new Date(),
        cancelledAt: new Date(),
      },
    }
  )

  const slotId = String(booking.slotId ?? "")
  if (ObjectId.isValid(slotId)) {
    await db.collection("doctorSlots").updateOne(
      { _id: new ObjectId(slotId), status: { $in: ["reserved", "booked", "available"] } },
      { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
    )
  }

  return {
    status: 200,
    body: {
      ok: true,
      message: wasPaid
        ? "Appointment cancelled. A refund has been requested."
        : "Appointment cancelled successfully.",
    },
  }
}
