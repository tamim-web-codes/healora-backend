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
  licenseDocumentUrl?: string
  consultationFee: number
  clinicAffiliation: string
  city: string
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

  return docs.map(normalizeDoctorProfile)
}

export type AdminDoctorFilter = {
  status?: string
  search?: string
}

export type AdminDoctorSummary = {
  total: number
  verified: number
  unverified: number
  suspended: number
}

export async function listAdminDoctors(filters: AdminDoctorFilter = {}) {
  const allDocs = await collection()
    .find({})
    .sort({ createdAt: -1 })
    .toArray()

  const normalized = allDocs.map(normalizeDoctorProfile)

  const summary: AdminDoctorSummary = {
    total: normalized.length,
    verified: normalized.filter((d) => d.isVerified && !d.isSuspended).length,
    unverified: normalized.filter((d) => !d.isVerified).length,
    suspended: normalized.filter((d) => d.isSuspended).length,
  }

  const status = (filters.status || "all").toLowerCase()
  const search = (filters.search || "").trim().toLowerCase()

  const filtered = normalized.filter((doc) => {
    if (status === "verified" && (!doc.isVerified || doc.isSuspended)) {
      return false
    }
    if (status === "unverified" && doc.isVerified) {
      return false
    }
    if (status === "suspended" && !doc.isSuspended) {
      return false
    }

    if (search) {
      const haystack = [
        doc.name,
        doc.email,
        doc.department,
        doc.specialtyTitle,
        doc.licenseNumber,
        doc.clinicAffiliation,
        doc.city,
      ]
        .join(" ")
        .toLowerCase()
      if (!haystack.includes(search)) {
        return false
      }
    }

    return true
  })

  return { doctors: filtered, summary }
}

export type DoctorVerificationAction =
  | { action: "verify"; isVerified?: boolean }
  | { action: "suspend"; isSuspended?: boolean }

export async function updateDoctorVerification(
  userId: string,
  payload: DoctorVerificationAction,
  adminEmail: string
) {
  const existingRaw = await collection().findOne({ userId })
  if (!existingRaw) {
    return { ok: false as const, status: 404, message: "Doctor profile not found." }
  }

  const existing = normalizeDoctorProfile(existingRaw)
  const now = new Date()
  const set: Record<string, unknown> = {
    updatedAt: now,
    reviewedAt: now,
    reviewedBy: adminEmail,
  }

  if (payload.action === "verify") {
    const nextVerified =
      typeof payload.isVerified === "boolean"
        ? payload.isVerified
        : !existing.isVerified
    set.isVerified = nextVerified
    set.verifiedAt = nextVerified ? now : null
  } else {
    const nextSuspended =
      typeof payload.isSuspended === "boolean"
        ? payload.isSuspended
        : !existing.isSuspended
    set.isSuspended = nextSuspended
  }

  await collection().updateOne(
    { userId },
    {
      $set: set,
      $unset: {
        verificationStatus: "",
        accountStatus: "",
        rejectionReason: "",
      },
    }
  )

  const updated = await collection().findOne({ userId })
  return {
    ok: true as const,
    data: updated ? normalizeDoctorProfile(updated) : existing,
  }
}
