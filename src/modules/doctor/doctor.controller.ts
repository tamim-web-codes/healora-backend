import type { Request, Response } from "express"

import { getDoctorDetails, getDoctorProfile, listDoctorProfiles, saveDoctorProfile } from "./doctor.service.js"

function parseProfile(body: Record<string, unknown>) {
  const userId = String(body.userId ?? "").trim()
  const name = String(body.name ?? "").trim()
  const email = String(body.email ?? "").trim()
  const phone = String(body.phone ?? "").trim()
  const image = String(body.image ?? "").trim()
  const role = String(body.role ?? "").trim()
  const department = String(body.department ?? "").trim()
  const specialtyTitle = String(body.specialtyTitle ?? "").trim()
  const bio = String(body.bio ?? "").trim()
  const licenseNumber = String(body.licenseNumber ?? "").trim()
  const licenseDocumentUrl = String(body.licenseDocumentUrl ?? "").trim()
  const consultationFee = Number(body.consultationFee)
  const clinicAffiliation = String(body.clinicAffiliation ?? "").trim()
  const city = String(body.city ?? "").trim()

  if (
    !userId ||
    !name ||
    !email ||
    !phone ||
    !image ||
    !department ||
    !specialtyTitle ||
    !licenseNumber ||
    !clinicAffiliation ||
    !city ||
    !Number.isFinite(consultationFee)
  ) {
    return { error: "Missing or invalid doctor profile fields." as const }
  }

  if (role !== "operator") {
    return { error: "Invalid role for doctor profile." as const }
  }

  if (consultationFee <= 0) {
    return { error: "Consultation fee must be greater than 0." as const }
  }

  return {
    data: {
      userId,
      name,
      email,
      phone,
      image,
      role: "operator" as const,
      department,
      specialtyTitle,
      bio,
      licenseNumber,
      licenseDocumentUrl,
      consultationFee,
      clinicAffiliation,
      city,
    },
  }
}

export async function postDoctorProfile(req: Request, res: Response) {
  const parsed = parseProfile(req.body as Record<string, unknown>)
  if ("error" in parsed) {
    res.status(400).json({ ok: false, message: parsed.error })
    return
  }

  // Enforce identity from the verified JWT/session: an operator can only
  // create/update their own profile. (Prevents privilege escalation / spoofing.)
  if (req.authUser?.role === "operator" && parsed.data.userId !== req.authUser.id) {
    res.status(403).json({ ok: false, message: "You can only update your own profile." })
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

export async function getDoctorDetailsById(req: Request, res: Response) {
  const userId = String(req.params.userId ?? "").trim()
  if (!userId) {
    res.status(400).json({ ok: false, message: "userId is required." })
    return
  }

  const result = await getDoctorDetails(userId)
  if (!result) {
    res.status(404).json({ ok: false, message: "Doctor profile not found." })
    return
  }

  res.json({ ok: true, data: result })
}

export async function getDoctorProfiles(req: Request, res: Response) {
  const pageRaw = Number(req.query.page)
  const limitRaw = Number(req.query.limit)
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const limit = Number.isInteger(limitRaw) && limitRaw > 0
    ? Math.min(limitRaw, 100)
    : 20

  const doctors = await listDoctorProfiles({
    search: String(req.query.search ?? ""),
    department: String(req.query.department ?? ""),
    city: String(req.query.city ?? ""),
  })

  const total = doctors.length
  const start = (page - 1) * limit
  const paged = doctors.slice(start, start + limit)

  res.json({
    ok: true,
    data: paged,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  })
}
