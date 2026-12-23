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
    const pageRaw = Number(req.query.page)
    const limitRaw = Number(req.query.limit)
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
    const limit = Number.isInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 50)
      : 15
    const result = await listAdminTransactions({
      search: String(req.query.search ?? ""),
      status: String(req.query.status ?? "all"),
      page,
      limit,
    })
    res.json({
      ok: true,
      data: result.transactions,
      pagination: result.pagination,
    })
  } catch (error) {
    console.error("List admin transactions error:", error)
    res.status(500).json({ ok: false, message: "Unable to load transactions." })
  }
}

export async function getAdminBookings(req: Request, res: Response) {
  try {
    const pageRaw = Number(req.query.page)
    const limitRaw = Number(req.query.limit)
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
    const limit = Number.isInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 50)
      : 5
    const result = await listAdminBookings({
      search: String(req.query.search ?? ""),
      status: String(req.query.status ?? "all"),
      page,
      limit,
    })
    res.json({
      ok: true,
      data: result.bookings,
      summary: result.summary,
      pagination: result.pagination,
    })
  } catch (error) {
    console.error("List admin bookings error:", error)
    res.status(500).json({ ok: false, message: "Unable to load bookings." })
  }
}

export async function getAdminUsers(req: Request, res: Response) {
  const role = String(req.query.role ?? "all").trim()
  const search = String(req.query.search ?? "").trim()
  const pageRaw = Number(req.query.page)
  const limitRaw = Number(req.query.limit)
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const limit = Number.isInteger(limitRaw) && limitRaw > 0
    ? Math.min(limitRaw, 50)
    : 10

  const result = await listAdminUsers({ role, search, page, limit })
  res.json({
    ok: true,
    data: result.users,
    summary: result.summary,
    pagination: result.pagination,
  })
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
  const pageRaw = Number(req.query.page)
  const limitRaw = Number(req.query.limit)
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const limit = Number.isInteger(limitRaw) && limitRaw > 0
    ? Math.min(limitRaw, 50)
    : 10

  const result = await listAdminDoctors({ status, search, page, limit })
  res.json({
    ok: true,
    data: result.doctors,
    summary: result.summary,
    pagination: result.pagination,
  })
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
