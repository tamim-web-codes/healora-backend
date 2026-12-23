import { db } from "../../config/database.js"
import { normalizeDoctorProfile } from "../doctor/doctor.service.js"
import { ObjectId } from "mongodb"

type StoredDoctorProfile = Parameters<typeof normalizeDoctorProfile>[0]

const collection = () => db.collection<StoredDoctorProfile>("doctors")

export type AdminDoctorFilter = {
  status?: string
  search?: string
  page?: number
  limit?: number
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
  page?: number
  limit?: number
}

export type AdminUserSummary = {
  total: number
  admin: number
  operator: number
  patient: number
}

export type AdminBooking = {
  id: string
  patientId: string
  patientName: string
  patientEmail: string
  patientPhone: string
  patientImage: string
  doctorId: string
  doctorName: string
  department: string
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
  symptoms: string
  medicalHistory: string
  createdAt: string | null
}

export type AdminTransaction = {
  id: string
  transactionId: string
  gateway: "Stripe"
  amount: number
  currency: string
  status: "paid" | "unpaid" | "cancelled"
  timestamp: string | null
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
  const collection = db.collection<StoredUser>("user")
  const role = (filters.role || "all").toLowerCase()
  const search = (filters.search || "").trim()
  const page = Number.isInteger(filters.page) && (filters.page ?? 0) > 0
    ? (filters.page as number)
    : 1
  const limit = Number.isInteger(filters.limit) && (filters.limit ?? 0) > 0
    ? Math.min(filters.limit as number, 50)
    : 10

  const allUsers = await collection.find({}).toArray()
  const normalized = allUsers.map(normalizeAdminUser)
  const summary: AdminUserSummary = {
    total: normalized.length,
    admin: normalized.filter((user) => user.role === "admin").length,
    operator: normalized.filter((user) => user.role === "operator").length,
    patient: normalized.filter((user) => user.role === "patient").length,
  }

  const query: Record<string, unknown> = {}
  if (role === "admin" || role === "operator") {
    query.role = role
  } else if (role === "patient") {
    query.$or = [
      { role: "patient" },
      { role: { $exists: false } },
      { role: null },
      { role: { $nin: ["admin", "operator", "patient"] } },
    ]
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const searchFilter = [
      "id",
      "name",
      "email",
      "phone",
      "phoneNumber",
    ].map((field) => ({
      [field]: { $regex: escaped, $options: "i" },
    }))

    if (query.$or) {
      query.$and = [{ $or: query.$or as Record<string, unknown>[] }, { $or: searchFilter }]
      delete query.$or
    } else {
      query.$or = searchFilter
    }
  }

  const filteredTotal = await collection.countDocuments(query)
  const docs = await collection
    .find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray()

  return {
    users: docs.map(normalizeAdminUser),
    summary,
    pagination: {
      page,
      limit,
      total: filteredTotal,
      totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
    },
  }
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

function toBookingIso(value: unknown) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export async function listAdminBookings(
  filters: { search?: string; status?: string; page?: number; limit?: number } = {}
) {
  const bookings = await db
    .collection<Record<string, unknown>>("bookings")
    .find({})
    .sort({ createdAt: -1 })
    .toArray()

  const patientIds = [
    ...new Set(
      bookings
        .map((booking) => String(booking.patientId ?? ""))
        .filter((id) => id && ObjectId.isValid(id))
    ),
  ]
  const doctorIds = [
    ...new Set(
      bookings
        .map((booking) => String(booking.doctorId ?? ""))
        .filter(Boolean)
    ),
  ]

  const [users, doctors] = await Promise.all([
    patientIds.length
      ? db.collection<Record<string, unknown>>("user").find({
          _id: { $in: patientIds.map((id) => new ObjectId(id)) },
        }).toArray()
      : Promise.resolve([]),
    doctorIds.length
      ? db.collection<Record<string, unknown>>("doctors").find({
          userId: { $in: doctorIds },
        }).toArray()
      : Promise.resolve([]),
  ])

  const userById = new Map(
    users.map((user) => [String(user._id), user])
  )
  const doctorById = new Map(
    doctors.map((doctor) => [String(doctor.userId), doctor])
  )

  const normalized: AdminBooking[] = bookings.map((booking) => {
    const patientId = String(booking.patientId ?? "")
    const patient = userById.get(patientId)
    const doctorId = String(booking.doctorId ?? "")
    const doctor = doctorById.get(doctorId)
    const bookingStatus = String(booking.bookingStatus ?? "pending")
    const paymentStatus = String(booking.paymentStatus ?? "unpaid")
    const transactionId = booking.transactionId
      ? String(booking.transactionId)
      : booking.stripePaymentIntentId
        ? String(booking.stripePaymentIntentId)
        : booking.stripeSessionId
          ? String(booking.stripeSessionId)
          : null

    return {
      id: String(booking._id),
      patientId,
      patientName: String(booking.patientName ?? patient?.name ?? "Patient"),
      patientEmail: String(booking.patientEmail ?? patient?.email ?? ""),
      patientPhone: String(patient?.phone ?? patient?.phoneNumber ?? ""),
      patientImage: String(patient?.image ?? ""),
      doctorId,
      doctorName: String(booking.doctorName ?? doctor?.name ?? ""),
      department: String(doctor?.department ?? ""),
      date: String(booking.date ?? ""),
      startTime: String(booking.startTime ?? ""),
      endTime: String(booking.endTime ?? ""),
      mode: String(booking.mode ?? "Online"),
      fee: Number(booking.amount ?? 0),
      currency: String(booking.currency ?? "bdt"),
      bookingStatus,
      paymentStatus,
      transactionId,
      meetLink: String(booking.meetLink ?? ""),
      symptoms: String(booking.symptoms ?? ""),
      medicalHistory: String(booking.medicalHistory ?? ""),
      createdAt: toBookingIso(booking.createdAt),
    }
  })

  const summary = {
    total: normalized.length,
    paid: normalized.filter((booking) => booking.paymentStatus === "paid").length,
    unpaid: normalized.filter((booking) => booking.paymentStatus !== "paid").length,
    cancelled: normalized.filter((booking) => booking.bookingStatus === "cancelled").length,
  }

  const status = (filters.status || "all").toLowerCase()
  const search = (filters.search || "").trim().toLowerCase()
  const filtered = normalized.filter((booking) => {
    if (status === "paid" && booking.paymentStatus !== "paid") return false
    if (status === "unpaid" && booking.paymentStatus === "paid") return false
    if (status === "cancelled" && booking.bookingStatus !== "cancelled") return false
    if (search) {
      const haystack = [
        booking.id,
        booking.patientName,
        booking.patientEmail,
        booking.patientPhone,
        booking.doctorName,
        booking.department,
        booking.transactionId,
      ].join(" ").toLowerCase()
      if (!haystack.includes(search)) return false
    }
    return true
  })

  const page = Number.isInteger(filters.page) && (filters.page ?? 0) > 0
    ? (filters.page as number)
    : 1
  const limit = Number.isInteger(filters.limit) && (filters.limit ?? 0) > 0
    ? (filters.limit as number)
    : 5
  const total = filtered.length
  const skip = (page - 1) * limit

  return {
    bookings: filtered.slice(skip, skip + limit),
    summary,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}

export async function listAdminTransactions(
  filters: {
    search?: string
    status?: string
    page?: number
    limit?: number
  } = {}
) {
  const { bookings } = await listAdminBookings({
    status: "all",
    page: 1,
    limit: 10000,
  })
  const search = (filters.search || "").trim().toLowerCase()
  const status = (filters.status || "all").toLowerCase()
  const page = Number.isInteger(filters.page) && (filters.page ?? 0) > 0
    ? (filters.page as number)
    : 1
  const limit = Number.isInteger(filters.limit) && (filters.limit ?? 0) > 0
    ? Math.min(filters.limit as number, 50)
    : 15

  const transactions: AdminTransaction[] = bookings
    .filter((booking) =>
      !search ||
      [booking.transactionId, "Stripe", booking.id]
        .join(" ")
        .toLowerCase()
        .includes(search)
    )
    .map((booking) => {
      let transactionStatus: AdminTransaction["status"] = "unpaid"
      if (booking.bookingStatus === "cancelled" || booking.paymentStatus === "cancelled") {
        transactionStatus = "cancelled"
      } else if (booking.paymentStatus === "paid") {
        transactionStatus = "paid"
      }

      return {
        id: booking.id,
        transactionId: booking.transactionId || `CS-${booking.id.slice(-12).toUpperCase()}`,
        gateway: "Stripe",
        amount: Number(booking.fee ?? 0),
        currency: String(booking.currency ?? "bdt"),
        status: transactionStatus,
        timestamp: booking.createdAt,
      }
    })

  const filtered =
    status === "all"
      ? transactions
      : transactions.filter((transaction) => transaction.status === status)

  const total = filtered.length
  const skip = (page - 1) * limit
  const paginated = filtered.slice(skip, skip + limit)

  return {
    transactions: paginated,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}

export async function listAdminDoctors(filters: AdminDoctorFilter = {}) {
  const [total, verified, unverified, suspended] = await Promise.all([
    collection().countDocuments({}),
    collection().countDocuments({
      isVerified: true,
      isSuspended: { $ne: true },
      accountStatus: { $ne: "suspended" },
    }),
    collection().countDocuments({ isVerified: { $ne: true } }),
    collection().countDocuments({
      $or: [
        { isSuspended: true },
        { accountStatus: "suspended" },
      ],
    }),
  ])

  const summary: AdminDoctorSummary = { total, verified, unverified, suspended }

  const status = (filters.status || "all").toLowerCase()
  const search = (filters.search || "").trim()
  const page = Number.isInteger(filters.page) && (filters.page ?? 0) > 0
    ? (filters.page as number)
    : 1
  const limit = Number.isInteger(filters.limit) && (filters.limit ?? 0) > 0
    ? Math.min(filters.limit as number, 50)
    : 10
  const query: Record<string, unknown> = {}

  if (status === "verified") {
    query.isVerified = true
    query.isSuspended = { $ne: true }
    query.accountStatus = { $ne: "suspended" }
  } else if (status === "unverified") {
    query.isVerified = { $ne: true }
  } else if (status === "suspended") {
    query.$or = [
      { isSuspended: true },
      { accountStatus: "suspended" },
    ]
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const searchFilter = [
      "name",
      "email",
      "department",
      "specialtyTitle",
      "licenseNumber",
      "clinicAffiliation",
      "city",
    ].map((field) => ({
      [field]: { $regex: escaped, $options: "i" },
    }))

    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchFilter }]
      delete query.$or
    } else {
      query.$or = searchFilter
    }
  }

  const filteredTotal = await collection().countDocuments(query)
  const skip = (page - 1) * limit
  const docs = await collection()
    .find(query)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .toArray()

  return {
    doctors: docs.map(normalizeDoctorProfile),
    summary,
    pagination: {
      page,
      limit,
      total: filteredTotal,
      totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
    },
  }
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
