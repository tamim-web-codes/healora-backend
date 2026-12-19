import type { Request, Response } from "express"

import {
  listAdminDoctors,
  updateDoctorVerification,
  type DoctorVerificationAction,
} from "./admin.service.js"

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
