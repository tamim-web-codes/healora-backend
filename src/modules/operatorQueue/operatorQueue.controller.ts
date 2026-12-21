import type { Request, Response } from "express"

import { listOperatorQueue, saveDoctorFeedback } from "./operatorQueue.service.js"

export async function getOperatorQueue(req: Request, res: Response) {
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
      : 5

    const result = await listOperatorQueue(req.authUser.id, { page, limit })
    res.json({ ok: true, data: result.items, pagination: result.pagination })
  } catch (error) {
    console.error("List operator queue error:", error)
    res.status(500).json({ ok: false, message: "Unable to load patient queue." })
  }
}

export async function postDoctorFeedback(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  const bookingId = String(req.params.bookingId ?? req.body?.bookingId ?? "").trim()

  try {
    const result = await saveDoctorFeedback({
      doctorId: req.authUser.id,
      doctorName: req.authUser.name,
      bookingId,
      rating: req.body?.rating,
      note: req.body?.note,
    })
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Save doctor feedback error:", error)
    res.status(500).json({ ok: false, message: "Unable to save feedback." })
  }
}
