import type { Request, Response } from "express"

import { cancelPatientAppointment, listPatientAppointments } from "./appointments.service.js"

export async function getPatientAppointments(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  try {
    const pageRaw = Number(req.query.page)
    const limitRaw = Number(req.query.limit)
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
    const limit = Number.isInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 50)
      : 100

    const result = await listPatientAppointments(req.authUser.id, { page, limit })
    res.json({
      ok: true,
      data: result.appointments,
      pagination: result.pagination,
    })
  } catch (error) {
    console.error("List patient appointments error:", error)
    res.status(500).json({ ok: false, message: "Unable to load appointments." })
  }
}

export async function cancelPatientBooking(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  try {
    const result = await cancelPatientAppointment(req.authUser.id, req.params.id)
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Cancel patient appointment error:", error)
    res.status(500).json({ ok: false, message: "Unable to cancel appointment." })
  }
}
