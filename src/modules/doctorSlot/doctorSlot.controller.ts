import type { Request, Response } from "express"

import {
  createDoctorSlot,
  deleteDoctorSlot,
  listDoctorSlots,
  updateDoctorSlot,
} from "./doctorSlot.service.js"

function parseSlot(body: Record<string, unknown>) {
  const doctorId = String(body.doctorId ?? "").trim()
  const doctorName = String(body.doctorName ?? "").trim()
  const date = String(body.date ?? "").trim()
  const startTime = String(body.startTime ?? "").trim()
  const endTime = String(body.endTime ?? "").trim()
  const fee = Number(body.fee)
  const mode = String(body.mode ?? "").trim()

  if (!doctorId || !date || !startTime || !endTime || !mode || !Number.isFinite(fee)) {
    return { error: "Please fill in all fields." as const }
  }

  if (fee <= 0) {
    return { error: "Please enter a valid consultation fee." as const }
  }

  // Consultation slots are online-only on this platform.
  if (mode !== "Online") {
    return { error: "Only online consultation slots are available." as const }
  }

  return {
    data: {
      doctorId,
      doctorName,
      date,
      startTime,
      endTime,
      fee,
      mode: "Online" as const,
    },
  }
}

export async function getDoctorSlots(req: Request, res: Response) {
  const doctorId = String(req.query.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }

  const pageRaw = Number(req.query.page)
  const limitRaw = Number(req.query.limit)
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const limit = Number.isInteger(limitRaw) && limitRaw > 0
    ? Math.min(limitRaw, 50)
    : 5

  const result = await listDoctorSlots(doctorId, { page, limit })
  res.json({
    ok: true,
    data: result.slots,
    pagination: result.pagination,
  })
}

export async function postDoctorSlot(req: Request, res: Response) {
  const parsed = parseSlot(req.body as Record<string, unknown>)
  if ("error" in parsed) {
    res.status(400).json({ ok: false, message: parsed.error })
    return
  }

  const result = await createDoctorSlot(parsed.data)
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message })
    return
  }

  res.status(201).json({ ok: true, data: result.data, message: "Slot added successfully." })
}

export async function patchDoctorSlot(req: Request, res: Response) {
  const parsed = parseSlot(req.body as Record<string, unknown>)
  if ("error" in parsed) {
    res.status(400).json({ ok: false, message: parsed.error })
    return
  }

  const result = await updateDoctorSlot(req.params.id, parsed.data)
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message })
    return
  }

  res.json({ ok: true, message: "Slot updated successfully." })
}

export async function removeDoctorSlot(req: Request, res: Response) {
  const doctorId = String(req.query.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }

  const result = await deleteDoctorSlot(req.params.id, doctorId)
  if (!result.ok) {
    res.status(result.status).json({ ok: false, message: result.message })
    return
  }

  res.json({ ok: true, message: "Slot deleted successfully." })
}
