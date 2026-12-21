import type { Request, Response } from "express"

import { getOperatorAnalytics } from "./analytics.service.js"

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
