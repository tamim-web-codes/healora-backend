import { db } from "../../config/database.js"
import { normalizeDoctorProfile } from "../doctor/doctor.service.js"

type StoredDoctorProfile = Parameters<typeof normalizeDoctorProfile>[0]

const collection = () => db.collection<StoredDoctorProfile>("doctors")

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

export type DoctorVerificationAction =
  | { action: "verify"; isVerified?: boolean }
  | { action: "suspend"; isSuspended?: boolean }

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
