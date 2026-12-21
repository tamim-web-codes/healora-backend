import type { Request, Response } from "express"

import {
  listAdminUsers,
  updateAdminUserRole,
  listAdminDoctors,
  updateDoctorVerification,
  listAdminBookings,
  listAdminTransactions,
  type AdminUserRole,
  type DoctorVerificationAction,
} from "./admin.service.js"

export async function getAdminTransactions(req: Request, res: Response) {
  try {
    const result = await listAdminTransactions({
      search: String(req.query.search ?? ""),
      status: String(req.query.status ?? "all"),
    })
    res.json({ ok: true, data: result.transactions })
  } catch (error) {
    console.error("List admin transactions error:", error)
    res.status(500).json({ ok: false, message: "Unable to load transactions." })
  }
}

export async function getAdminBookings(req: Request, res: Response) {
  try {
    const result = await listAdminBookings({
      search: String(req.query.search ?? ""),
      status: String(req.query.status ?? "all"),
    })
    res.json({ ok: true, data: result.bookings, summary: result.summary })
  } catch (error) {
    console.error("List admin bookings error:", error)
    res.status(500).json({ ok: false, message: "Unable to load bookings." })
  }
}

export async function getAdminUsers(req: Request, res: Response) {
  const role = String(req.query.role ?? "all").trim()
  const search = String(req.query.search ?? "").trim()

  const result = await listAdminUsers({ role, search })
  res.json({ ok: true, data: result.users, summary: result.summary })
}

export async function patchAdminUserRole(req: Request, res: Response) {
  const userId = String(req.params.userId ?? "").trim()
  if (!userId) {
    res.status(400).json({ ok: false, message: "userId is required." })
    return
  }

  const role = String(
    ((req.body ?? {}) as Record<string, unknown>).role ?? ""
  ).trim()
  if (!["admin", "operator", "patient"].includes(role)) {
    res.status(400).json({
      ok: false,
      message: "Invalid role. Expected admin, operator, or patient.",
    })
    return
  }

  const result = await updateAdminUserRole(userId, role as AdminUserRole)
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message })
    return
  }

  res.json({
    ok: true,
    data: result.data,
    message: "User role updated successfully.",
  })
}

export async function getAdminDoctors(req: Request, res: Response) {
  const status = String(req.query.status ?? "all").trim()
  const search = String(req.query.search ?? "").trim()

  const result = await listAdminDoctors({ status, search })
  res.json({ ok: true, data: result.doctors, summary: result.summary })
}

function parseVerificationAction(
  body: Record<string, unknown>
): { data: DoctorVerificationAction } | { error: string } {
  const action = String(body.action ?? "").trim()

  if (action === "verify") {
    return {
      data: {
        action: "verify",
        isVerified:
          typeof body.isVerified === "boolean" ? body.isVerified : undefined,
      },
    }
  }

  if (action === "suspend") {
    return {
      data: {
        action: "suspend",
        isSuspended:
          typeof body.isSuspended === "boolean" ? body.isSuspended : undefined,
      },
    }
  }

  return {
    error: "Invalid action. Expected verify or suspend.",
  }
}

export async function patchAdminDoctorVerification(
  req: Request,
  res: Response
) {
  const userId = String(req.params.userId ?? "").trim()
  if (!userId) {
    res.status(400).json({ ok: false, message: "userId is required." })
    return
  }

  const parsed = parseVerificationAction(
    (req.body ?? {}) as Record<string, unknown>
  )
  if ("error" in parsed) {
    res.status(400).json({ ok: false, message: parsed.error })
    return
  }

  const result = await updateDoctorVerification(
    userId,
    parsed.data,
    req.authUser?.email || "admin"
  )

  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message })
    return
  }

  res.json({
    ok: true,
    data: result.data,
    message: "Doctor status updated successfully.",
  })
}
