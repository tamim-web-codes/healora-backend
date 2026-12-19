import { db } from "../../config/database.js"

export type DoctorProfile = {
  userId: string
  name: string
  email: string
  phone: string
  image: string
  role: "operator"
  department: string
  specialtyTitle: string
  licenseNumber: string
  consultationFee: number
  clinicAffiliation: string
  city: string
  verificationStatus: "pending" | "verified" | "rejected"
  createdAt: Date
  updatedAt: Date
}

export type DoctorProfileInput = Omit<DoctorProfile, "verificationStatus" | "createdAt" | "updatedAt">

const collection = () => db.collection<DoctorProfile>("doctors")

export async function saveDoctorProfile(input: DoctorProfileInput) {
  const now = new Date()

  const result = await collection().updateOne(
    { userId: input.userId },
    {
      $set: {
        ...input,
        verificationStatus: "pending",
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  )

  return {
    ok: true as const,
    data: {
      ...input,
      verificationStatus: "pending" as const,
    },
    created: result.upsertedCount > 0,
  }
}

export async function getDoctorProfile(userId: string) {
  const doc = await collection().findOne({ userId })
  return doc ?? null
}

export type DoctorSearchFilters = {
  search?: string
  department?: string
  city?: string
}

export async function listDoctorProfiles(filters: DoctorSearchFilters = {}) {
  const and: Record<string, unknown>[] = [
    { verificationStatus: { $ne: "rejected" } },
  ]

  if (filters.department) {
    and.push({ department: { $regex: filters.department, $options: "i" } })
  }

  if (filters.city) {
    and.push({ city: { $regex: filters.city, $options: "i" } })
  }

  if (filters.search) {
    and.push({
      $or: [
        { name: { $regex: filters.search, $options: "i" } },
        { department: { $regex: filters.search, $options: "i" } },
        { specialtyTitle: { $regex: filters.search, $options: "i" } },
        { clinicAffiliation: { $regex: filters.search, $options: "i" } },
        { city: { $regex: filters.search, $options: "i" } },
      ],
    })
  }

  return collection()
    .find({ $and: and })
    .sort({ verificationStatus: 1, createdAt: -1 })
    .toArray()
}
