import type { Request, Response } from "express"

import {
  getAdminAnalytics,
  getOperatorAnalytics,
  getPublicCareQuality,
} from "./analytics.service.js"

export async function getPublicCareQualityHandler(
  _req: Request,
  res: Response
) {
  try {
    const data = await getPublicCareQuality()
    res.json({ ok: true, data })
  } catch (error) {
    console.error("Public care quality error:", error)
    res.status(500).json({
      ok: false,
      message: "Unable to load care quality information.",
    })
  }
}

export async function getAdminAnalyticsHandler(req: Request, res: Response) {
  try {
    const data = await getAdminAnalytics()
    res.json({ ok: true, data })
  } catch (error) {
    console.error("Admin analytics error:", error)
    res.status(500).json({ ok: false, message: "Unable to load analytics." })
  }
}

export async function getOperatorAnalyticsHandler(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  try {
    const data = await getOperatorAnalytics(req.authUser.id)
    res.json({ ok: true, data })
  } catch (error) {
    console.error("Operator analytics error:", error)
    res.status(500).json({ ok: false, message: "Unable to load analytics." })
  }
}
