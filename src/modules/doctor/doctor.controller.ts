import type { Request, Response } from "express"

import {
  getDoctorProfile,
  listAdminDoctors,
  listDoctorProfiles,
  saveDoctorProfile,
  updateDoctorVerification,
  type DoctorProfileInput,
  type DoctorVerificationAction,
} from "./doctor.service.js"

function isSafeUrl(value: string) {
  if (!value) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

function parseProfile(body: Record<string, unknown>) {
  const userId = String(body.userId ?? "").trim()
  const name = String(body.name ?? "").trim()
  const email = String(body.email ?? "").trim().toLowerCase()
  const phone = String(body.phone ?? "").trim()
  const image = String(body.image ?? "").trim()
  const department = String(body.department ?? "").trim()
  const specialtyTitle = String(body.specialtyTitle ?? "").trim()
  const licenseNumber = String(body.licenseNumber ?? "").trim()
  const licenseDocumentUrl = String(body.licenseDocumentUrl ?? "").trim()
  const clinicAffiliation = String(body.clinicAffiliation ?? "").trim()
  const city = String(body.city ?? "").trim()
  const consultationFee = Number(body.consultationFee)

  if (!userId || !name || !email || !department) {
    return { error: "userId, name, email and department are required." as const }
  }

  if (!Number.isFinite(consultationFee) || consultationFee < 0) {
    return { error: "Please enter a valid consultation fee." as const }
  }

  if (!isSafeUrl(licenseDocumentUrl)) {
    return { error: "Please provide a valid license document URL." as const }
  }

  const data: DoctorProfileInput = {
    userId,
    name,
    email,
    phone,
    image,
    role: "operator",
    department,
    specialtyTitle,
    licenseNumber,
    licenseDocumentUrl,
    consultationFee,
    clinicAffiliation,
    city,
  }

  return { data }
}

export async function postDoctorProfile(req: Request, res: Response) {
  const parsed = parseProfile(req.body as Record<string, unknown>)
  if ("error" in parsed) {
    res.status(400).json({ ok: false, message: parsed.error })
    return
  }

  const result = await saveDoctorProfile(parsed.data)
  res.status(201).json({
    ok: true,
    data: result.data,
    message: "Doctor profile saved successfully.",
  })
}

export async function getDoctorProfileById(req: Request, res: Response) {
  const userId = String(req.params.userId ?? "").trim()
  if (!userId) {
    res.status(400).json({ ok: false, message: "userId is required." })
    return
  }

  const profile = await getDoctorProfile(userId)
  if (!profile) {
    res.status(404).json({ ok: false, message: "Doctor profile not found." })
    return
  }

  res.json({ ok: true, data: profile })
}

export async function getDoctorProfiles(req: Request, res: Response) {
  const search = String(req.query.search ?? "").trim()
  const department = String(req.query.department ?? "").trim()
  const city = String(req.query.city ?? "").trim()

  const profiles = await listDoctorProfiles({ search, department, city })
  res.json({ ok: true, data: profiles })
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
