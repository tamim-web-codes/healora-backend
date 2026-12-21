import { ObjectId } from "mongodb"

import { db } from "../../config/database.js"

export type SlotMode = "In-Person" | "Online"
export type SlotStatus = "available" | "reserved" | "booked"

export type DoctorSlot = {
  id: string
  date: string
  startTime: string
  endTime: string
  fee: number
  mode: SlotMode
  status: SlotStatus
}

type SlotInput = {
  doctorId: string
  doctorName: string
  date: string
  startTime: string
  endTime: string
  fee: number
  mode: SlotMode
}

const collection = () => db.collection("doctorSlots")

export async function listDoctorSlots(
  doctorId: string,
  options: { page: number; limit: number }
) {
  const total = await collection().countDocuments({ doctorId })
  const skip = (options.page - 1) * options.limit
  const docs = await collection()
    .find({ doctorId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(options.limit)
    .toArray()

  const slots = docs.map((doc) => ({
    id: doc._id.toString(),
    date: String(doc.date ?? ""),
    startTime: String(doc.startTime ?? ""),
    endTime: String(doc.endTime ?? ""),
    fee: Number(doc.fee ?? 0),
    mode: (doc.mode as SlotMode) ?? "In-Person",
    status: (doc.status as SlotStatus) ?? "available",
  }))

  return {
    slots,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  }
}

async function hasConflict(input: SlotInput, excludeId?: string) {
  const filter: Record<string, unknown> = {
    doctorId: input.doctorId,
    date: input.date,
    startTime: { $lt: input.endTime },
    endTime: { $gt: input.startTime },
  }

  if (excludeId && ObjectId.isValid(excludeId)) {
    filter._id = { $ne: new ObjectId(excludeId) }
  }

  const found = await collection().findOne(filter)
  return found !== null
}

export async function createDoctorSlot(input: SlotInput) {
  const conflict = await hasConflict(input)
  if (conflict) {
    return { ok: false as const, status: 409, message: "This time slot conflicts with an existing slot." }
  }

  const result = await collection().insertOne({
    doctorId: input.doctorId,
    doctorName: input.doctorName,
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    fee: input.fee,
    mode: input.mode,
    status: "available",
    createdAt: new Date(),
  })

  return {
    ok: true as const,
    data: {
      id: result.insertedId.toString(),
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      fee: input.fee,
      mode: input.mode,
      status: "available" as const,
    },
  }
}

export async function updateDoctorSlot(slotId: string, input: SlotInput) {
  if (!ObjectId.isValid(slotId)) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }

  const existing = await collection().findOne({ _id: new ObjectId(slotId), doctorId: input.doctorId })
  if (!existing) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }
  if (existing.status === "booked" || existing.status === "reserved") {
    return { ok: false as const, status: 409, message: "Booked slots cannot be updated." }
  }

  const conflict = await hasConflict(input, slotId)
  if (conflict) {
    return { ok: false as const, status: 409, message: "This time slot conflicts with an existing slot." }
  }

  const result = await collection().updateOne(
    { _id: new ObjectId(slotId), doctorId: input.doctorId },
    {
      $set: {
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        fee: input.fee,
        mode: input.mode,
        status: "available",
        updatedAt: new Date(),
      },
    }
  )

  if (result.matchedCount === 0) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }

  return { ok: true as const }
}

export async function deleteDoctorSlot(slotId: string, doctorId: string) {
  if (!ObjectId.isValid(slotId)) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }

  const existing = await collection().findOne({ _id: new ObjectId(slotId), doctorId })
  if (!existing) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }
  if (existing.status === "booked" || existing.status === "reserved") {
    return { ok: false as const, status: 409, message: "Booked slots cannot be deleted." }
  }

  const result = await collection().deleteOne({
    _id: new ObjectId(slotId),
    doctorId,
  })

  if (result.deletedCount === 0) {
    return { ok: false as const, status: 404, message: "Slot not found." }
  }

  return { ok: true as const }
}
