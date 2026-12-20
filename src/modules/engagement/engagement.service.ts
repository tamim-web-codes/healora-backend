import { db } from "../../config/database.js"

export type RatingSummary = { average: number; count: number }

export async function getRatingSummaries(
  doctorIds: string[]
): Promise<Map<string, RatingSummary>> {
  const ids = [...new Set(doctorIds.filter(Boolean))]
  if (ids.length === 0) return new Map()

  const docs = await db
    .collection("ratings")
    .aggregate<{ _id: string; average: number; count: number }>([
      { $match: { doctorId: { $in: ids } } },
      {
        $group: {
          _id: "$doctorId",
          average: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray()

  return new Map(
    docs.map((doc) => [
      String(doc._id),
      {
        average: Math.round(Number(doc.average) * 10) / 10,
        count: Number(doc.count),
      },
    ])
  )
}

async function findVerifiedDoctor(doctorId: string) {
  return db.collection("doctors").findOne({
    userId: doctorId,
    isVerified: true,
    isSuspended: { $ne: true },
    accountStatus: { $ne: "suspended" },
  })
}

export async function listSavedSpecialists(patientId: string) {
  const docs = await db
    .collection("savedSpecialists")
    .find({ patientId }, { projection: { doctorId: 1, _id: 0 } })
    .toArray()
  return docs.map((doc) => String(doc.doctorId))
}

export async function saveSpecialist(patientId: string, doctorId: string) {
  const doctor = await findVerifiedDoctor(doctorId)
  if (!doctor) {
    return { status: 404, body: { ok: false, message: "Specialist not found." } }
  }

  try {
    await db.collection("savedSpecialists").updateOne(
      { patientId, doctorId },
      { $setOnInsert: { patientId, doctorId, createdAt: new Date() } },
      { upsert: true }
    )
  } catch (error) {
    const duplicate =
      error instanceof Error &&
      (("code" in error && error.code === 11000) ||
        error.message.toLowerCase().includes("duplicate"))
    if (!duplicate) {
      throw error
    }
  }

  return { status: 200, body: { ok: true, saved: true } }
}

export async function unsaveSpecialist(patientId: string, doctorId: string) {
  await db.collection("savedSpecialists").deleteOne({ patientId, doctorId })
  return { status: 200, body: { ok: true, saved: false } }
}

export async function getMyRating(patientId: string, doctorId: string) {
  const doc = await db.collection("ratings").findOne({ patientId, doctorId })
  return doc ? Number(doc.rating) : null
}

export async function rateSpecialist(
  patientId: string,
  doctorId: string,
  rating: unknown
) {
  const value = Number(rating)
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    return {
      status: 400,
      body: { ok: false, message: "Rating must be a whole number from 1 to 5." },
    }
  }

  const doctor = await findVerifiedDoctor(doctorId)
  if (!doctor) {
    return { status: 404, body: { ok: false, message: "Specialist not found." } }
  }

  const existingRating = await db.collection("ratings").findOne({
    patientId,
    doctorId,
  })
  if (existingRating) {
    return {
      status: 409,
      body: {
        ok: false,
        message:
          "You have already rated this specialist. One rating per patient is allowed.",
      },
    }
  }

  try {
    await db.collection("ratings").insertOne({
      patientId,
      doctorId,
      rating: value,
      createdAt: new Date(),
    })
  } catch (error) {
    const duplicate =
      error instanceof Error &&
      (("code" in error && error.code === 11000) ||
        error.message.toLowerCase().includes("duplicate"))
    if (duplicate) {
      return {
        status: 409,
        body: {
          ok: false,
          message: "You have already rated this specialist. One rating per patient is allowed.",
        },
      }
    }
    throw error
  }

  return { status: 201, body: { ok: true, rating: value } }
}
