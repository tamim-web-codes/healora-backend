import { db } from "../../config/database.js"
import { getRatingSummaries } from "../engagement/engagement.service.js"

export type DoctorProfile = {
  userId: string
  name: string
  email: string
  phone: string
  image: string
  role: "operator"
  department: string
  specialtyTitle: string
  bio?: string
  licenseNumber: string
  licenseDocumentUrl?: string
  consultationFee: number
  clinicAffiliation: string
  city: string
  rating?: number
  ratingCount?: number
  isVerified: boolean
  isSuspended: boolean
  verifiedAt?: Date | null
  reviewedAt?: Date | null
  reviewedBy?: string | null
  createdAt: Date
  updatedAt: Date
}

type StoredDoctorProfile = Omit<DoctorProfile, "isVerified" | "isSuspended"> & {
  isVerified?: boolean
  isSuspended?: boolean
  accountStatus?: string
}

export type DoctorProfileInput = Omit<
  DoctorProfile,
  | "isVerified"
  | "isSuspended"
  | "verifiedAt"
  | "reviewedAt"
  | "reviewedBy"
  | "createdAt"
  | "updatedAt"
>

const collection = () => db.collection<StoredDoctorProfile>("doctors")

export function normalizeDoctorProfile(doc: StoredDoctorProfile): DoctorProfile {
  return {
    userId: doc.userId,
    name: doc.name,
    email: doc.email,
    phone: doc.phone,
    image: doc.image,
    role: "operator",
    department: doc.department,
    specialtyTitle: doc.specialtyTitle,
    bio: doc.bio || "",
    licenseNumber: doc.licenseNumber,
    licenseDocumentUrl: doc.licenseDocumentUrl || "",
    consultationFee: Number(doc.consultationFee || 0),
    clinicAffiliation: doc.clinicAffiliation,
    city: doc.city,
    isVerified: doc.isVerified === true,
    isSuspended: doc.isSuspended === true || doc.accountStatus === "suspended",
    verifiedAt: doc.verifiedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    reviewedBy: doc.reviewedBy ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

export async function saveDoctorProfile(input: DoctorProfileInput) {
  const now = new Date()
  const existing = await collection().findOne({ userId: input.userId })

  const updateFields: Record<string, unknown> = {
    ...input,
    licenseDocumentUrl: input.licenseDocumentUrl || "",
    updatedAt: now,
  }

  if (!existing) {
    updateFields.isVerified = false
    updateFields.isSuspended = false
    updateFields.verifiedAt = null
    updateFields.reviewedAt = null
    updateFields.reviewedBy = null
  }

  const result = await collection().updateOne(
    { userId: input.userId },
    {
      $set: updateFields,
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  )

  const saved = await collection().findOne({ userId: input.userId })

  return {
    ok: true as const,
    data: saved
      ? normalizeDoctorProfile(saved)
      : {
          ...input,
          licenseDocumentUrl: input.licenseDocumentUrl || "",
          isVerified: false,
          isSuspended: false,
          verifiedAt: null,
          reviewedAt: null,
          reviewedBy: null,
          createdAt: now,
          updatedAt: now,
        },
    created: result.upsertedCount > 0,
  }
}

export async function getDoctorProfile(userId: string) {
  const doc = await collection().findOne({ userId })
  return doc ? normalizeDoctorProfile(doc) : null
}

export type DoctorDetails = {
  doctor: DoctorProfile
  slots: Array<{
    id: string
    date: string
    startTime: string
    endTime: string
    fee: number
    mode: "In-Person" | "Online"
    status: "available" | "reserved" | "booked"
  }>
}

export async function getDoctorDetails(userId: string): Promise<DoctorDetails | null> {
  const docs = await collection()
    .aggregate([
      {
        $match: {
          userId,
          isVerified: true,
          isSuspended: { $ne: true },
          accountStatus: { $ne: "suspended" },
        },
      },
      {
        $lookup: {
          from: "doctorSlots",
          let: { doctorUserId: "$userId" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$doctorId", "$$doctorUserId"] },
              },
            },
            { $sort: { date: 1, startTime: 1 } },
          ],
          as: "availableSlots",
        },
      },
      {
        $project: {
          _id: 0,
          availableSlots: {
            $map: {
              input: "$availableSlots",
              as: "slot",
              in: {
                id: { $toString: "$$slot._id" },
                date: "$$slot.date",
                startTime: "$$slot.startTime",
                endTime: "$$slot.endTime",
                fee: "$$slot.fee",
                mode: "$$slot.mode",
                status: "$$slot.status",
              },
            },
          },
          doctor: "$$ROOT",
        },
      },
    ])
    .limit(1)
    .toArray()

  if (docs.length === 0) return null

  const result = docs[0] as {
    doctor: StoredDoctorProfile
    availableSlots: DoctorDetails["slots"]
  }

  const doctor = normalizeDoctorProfile(result.doctor)
  const summaries = await getRatingSummaries([doctor.userId])
  return {
    doctor: {
      ...doctor,
      rating: summaries.get(doctor.userId)?.average ?? 0,
      ratingCount: summaries.get(doctor.userId)?.count ?? 0,
    },
    slots: result.availableSlots,
  }
}

export type DoctorSearchFilters = {
  search?: string
  department?: string
  city?: string
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// Public Find Specialists query: ONLY verified and non-suspended doctors.
export async function listDoctorProfiles(filters: DoctorSearchFilters = {}) {
  const and: Record<string, unknown>[] = [
    { isVerified: true },
    { isSuspended: { $ne: true } },
    { accountStatus: { $ne: "suspended" } },
  ]

  if (filters.department) {
    and.push({
      department: { $regex: escapeRegex(filters.department), $options: "i" },
    })
  }

  if (filters.city) {
    and.push({ city: { $regex: escapeRegex(filters.city), $options: "i" } })
  }

  if (filters.search) {
    const safeSearch = escapeRegex(filters.search)
    and.push({
      $or: [
        { name: { $regex: safeSearch, $options: "i" } },
        { department: { $regex: safeSearch, $options: "i" } },
        { specialtyTitle: { $regex: safeSearch, $options: "i" } },
        { clinicAffiliation: { $regex: safeSearch, $options: "i" } },
        { city: { $regex: safeSearch, $options: "i" } },
      ],
    })
  }

  const docs = await collection()
    .find({ $and: and })
    .sort({ verifiedAt: -1, createdAt: -1 })
    .toArray()

  const profiles = docs.map(normalizeDoctorProfile)
  const summaries = await getRatingSummaries(profiles.map((p) => p.userId))
  return profiles.map((profile) => ({
    ...profile,
    rating: summaries.get(profile.userId)?.average ?? 0,
    ratingCount: summaries.get(profile.userId)?.count ?? 0,
  }))
}

