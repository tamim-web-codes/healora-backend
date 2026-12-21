import { ObjectId } from "mongodb"

import { db } from "../../config/database.js"

export type OperatorQueueItem = {
  id: string
  bookingId: string
  slotId: string
  patientId: string
  patientName: string
  patientEmail: string
  patientImage?: string
  patientPhone?: string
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
  symptoms?: string
  medicalHistory?: string
  createdAt: string | null
  feedback?: {
    rating: number
    note: string
    doctorName: string
    createdAt: string
  } | null
}

type StoredBooking = {
  _id: ObjectId
  patientId?: string
  patientName?: string
  patientEmail?: string
  doctorId?: string
  slotId?: string
  date?: string | Date
  startTime?: string
  endTime?: string
  mode?: string
  amount?: number
  currency?: string
  bookingStatus?: string
  paymentStatus?: string
  transactionId?: string | null
  meetLink?: string
  symptoms?: string
  medicalHistory?: string
  createdAt?: Date | string
  doctorFeedback?: {
    rating: number
    note: string
    doctorName: string
    createdAt: Date | string
  }
}

function toIso(value: Date | string | undefined | null) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export async function listOperatorQueue(
  doctorId: string,
  options: { page: number; limit: number }
) {
  const collection = db.collection<StoredBooking>("bookings")
  const total = await collection.countDocuments({ doctorId })
  const skip = (options.page - 1) * options.limit

  const bookings = await collection
    .find({ doctorId })
    .sort({ date: 1, startTime: 1, createdAt: -1 })
    .skip(skip)
    .limit(options.limit)
    .toArray()

  if (bookings.length === 0) {
    return {
      items: [],
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / options.limit)),
      },
    }
  }

  const patientIds = [
    ...new Set(bookings.map((booking) => String(booking.patientId ?? "")).filter(Boolean)),
  ]
  const users = patientIds.length
    ? await db
        .collection("user")
        .find({ _id: { $in: patientIds.map((id) => new ObjectId(id)) } })
        .toArray()
    : []
  const userById = new Map(
    users
      .filter((user) => ObjectId.isValid(String(user._id)))
      .map((user) => [String(user._id), user])
  )

  const items = bookings.map((booking) => {
    const user = userById.get(String(booking.patientId ?? ""))
    const feedback = booking.doctorFeedback
    return {
      id: booking._id.toString(),
      bookingId: booking._id.toString(),
      slotId: String(booking.slotId ?? ""),
      patientId: String(booking.patientId ?? ""),
      patientName: String(booking.patientName ?? user?.name ?? "Patient"),
      patientEmail: String(booking.patientEmail ?? user?.email ?? ""),
      patientImage: user?.image ? String(user.image) : undefined,
      patientPhone: user?.phone ? String(user.phone) : undefined,
      date: String(booking.date ?? ""),
      startTime: String(booking.startTime ?? ""),
      endTime: String(booking.endTime ?? ""),
      mode: String(booking.mode ?? "Online"),
      fee: Number(booking.amount ?? 0),
      currency: String(booking.currency ?? "bdt"),
      bookingStatus: String(booking.bookingStatus ?? "pending"),
      paymentStatus: String(booking.paymentStatus ?? "unpaid"),
      transactionId: booking.transactionId ? String(booking.transactionId) : null,
      meetLink: String(booking.meetLink ?? ""),
      symptoms: booking.symptoms ? String(booking.symptoms) : undefined,
      medicalHistory: booking.medicalHistory ? String(booking.medicalHistory) : undefined,
      createdAt: toIso(booking.createdAt),
      feedback: feedback
        ? {
            rating: Number(feedback.rating),
            note: String(feedback.note ?? ""),
            doctorName: String(feedback.doctorName ?? ""),
            createdAt: toIso(feedback.createdAt) ?? "",
          }
        : null,
    }
  })

  return {
    items,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  }
}

export async function saveDoctorFeedback(input: {
  doctorId: string
  doctorName: string
  bookingId: string
  rating: unknown
  note: unknown
}) {
  if (!ObjectId.isValid(input.bookingId)) {
    return { status: 404, body: { ok: false, message: "Appointment not found." } }
  }

  const rating = Number(input.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { status: 400, body: { ok: false, message: "Rating must be a whole number from 1 to 5." } }
  }

  const note = String(input.note ?? "").trim()
  if (note.length < 3 || note.length > 1000) {
    return { status: 400, body: { ok: false, message: "Feedback note must be between 3 and 1000 characters." } }
  }

  const result = await db.collection("bookings").updateOne(
    { _id: new ObjectId(input.bookingId), doctorId: input.doctorId },
    {
      $set: {
        doctorFeedback: {
          rating,
          note,
          doctorName: input.doctorName,
          createdAt: new Date(),
        },
        updatedAt: new Date(),
      },
    }
  )

  if (result.matchedCount === 0) {
    return { status: 404, body: { ok: false, message: "Appointment not found." } }
  }

  return { status: 200, body: { ok: true, message: "Feedback saved successfully." } }
}
