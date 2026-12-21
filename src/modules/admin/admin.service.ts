import { db } from "../../config/database.js"
import { normalizeDoctorProfile } from "../doctor/doctor.service.js"
import { ObjectId } from "mongodb"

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

export type AdminUserRole = "admin" | "operator" | "patient"

export type AdminUserFilter = {
  role?: string
  search?: string
}

export type AdminUserSummary = {
  total: number
  admin: number
  operator: number
  patient: number
}

type StoredUser = {
  _id: ObjectId | string
  id?: string
  name?: string
  email?: string
  phone?: string
  phoneNumber?: string
  emailVerified?: boolean
  image?: string | null
  role?: string
  createdAt?: Date | string
  updatedAt?: Date | string
  [key: string]: unknown
}

function toIso(value: Date | string | undefined) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function normalizeAdminUser(user: StoredUser) {
  const role = ["admin", "operator", "patient"].includes(
    String(user.role ?? "")
  )
    ? (user.role as AdminUserRole)
    : "patient"

  return {
    id: String(user.id ?? user._id),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    phone: String(user.phone ?? user.phoneNumber ?? ""),
    emailVerified: Boolean(user.emailVerified),
    image: user.image ?? null,
    role,
    createdAt: toIso(user.createdAt),
    updatedAt: toIso(user.updatedAt),
  }
}

function userFilters(userId: string): Record<string, unknown>[] {
  const filters: Record<string, unknown>[] = [{ id: userId }]
  if (ObjectId.isValid(userId)) {
    filters.push({ _id: new ObjectId(userId) })
  }
  filters.push({ _id: userId })
  return filters
}

export async function listAdminUsers(filters: AdminUserFilter = {}) {
  const allUsers = await db
    .collection<StoredUser>("user")
    .find({})
    .sort({ createdAt: -1 })
    .toArray()

  const normalized = allUsers.map(normalizeAdminUser)
  const summary: AdminUserSummary = {
    total: normalized.length,
    admin: normalized.filter((user) => user.role === "admin").length,
    operator: normalized.filter((user) => user.role === "operator").length,
    patient: normalized.filter((user) => user.role === "patient").length,
  }

  const role = (filters.role || "all").toLowerCase()
  const search = (filters.search || "").trim().toLowerCase()

  const users = normalized.filter((user) => {
    if (role !== "all" && user.role !== role) return false
    if (
      search &&
      ![user.id, user.name, user.email, user.role]
        .join(" ")
        .toLowerCase()
        .includes(search)
    ) {
      return false
    }
    return true
  })

  return { users, summary }
}

export async function updateAdminUserRole(
  userId: string,
  role: AdminUserRole
) {
  const collection = db.collection<StoredUser>("user")
  const existing = await collection.findOne({ $or: userFilters(userId) })
  if (!existing) {
    return { ok: false as const, status: 404, message: "User not found." }
  }

  await collection.updateOne(
    { $or: userFilters(userId) },
    { $set: { role, updatedAt: new Date() } }
  )

  const updated = await collection.findOne({ $or: userFilters(userId) })
  return {
    ok: true as const,
    data: updated ? normalizeAdminUser(updated) : normalizeAdminUser(existing),
  }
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
