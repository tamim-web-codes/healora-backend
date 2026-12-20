import type { Request, Response } from "express"

import {
  getMyRating,
  listSavedSpecialists,
  rateSpecialist,
  saveSpecialist,
  unsaveSpecialist,
} from "./engagement.service.js"

export async function getSavedSpecialists(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }
  try {
    const doctorIds = await listSavedSpecialists(req.authUser.id)
    res.json({ ok: true, data: doctorIds })
  } catch (error) {
    console.error("List saved specialists error:", error)
    res.status(500).json({ ok: false, message: "Unable to load saved specialists." })
  }
}

export async function postSavedSpecialist(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }
  const doctorId = String(req.body?.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }
  try {
    const result = await saveSpecialist(req.authUser.id, doctorId)
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Save specialist error:", error)
    res.status(500).json({ ok: false, message: "Unable to save specialist." })
  }
}

export async function deleteSavedSpecialist(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }
  const doctorId = String(req.params.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }
  try {
    const result = await unsaveSpecialist(req.authUser.id, doctorId)
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Unsave specialist error:", error)
    res.status(500).json({ ok: false, message: "Unable to remove saved specialist." })
  }
}

export async function getPatientRating(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }
  const doctorId = String(req.query.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }
  try {
    const rating = await getMyRating(req.authUser.id, doctorId)
    res.json({ ok: true, rating })
  } catch (error) {
    console.error("Get patient rating error:", error)
    res.status(500).json({ ok: false, message: "Unable to load your rating." })
  }
}

export async function postPatientRating(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }
  const doctorId = String(req.body?.doctorId ?? "").trim()
  if (!doctorId) {
    res.status(400).json({ ok: false, message: "doctorId is required." })
    return
  }
  try {
    const result = await rateSpecialist(
      req.authUser.id,
      doctorId,
      req.body?.rating
    )
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Rate specialist error:", error)
    res.status(500).json({ ok: false, message: "Unable to submit rating." })
  }
}
