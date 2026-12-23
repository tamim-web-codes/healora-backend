import type { NextFunction, Request, Response } from "express"

import { resolveAuthUser } from "../auth/resolveAuthUser.js"

export async function requireOperator(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const user = await resolveAuthUser(req)
    if (!user) {
      res.status(401).json({ ok: false, message: "Authentication required." })
      return
    }
    if (user.role !== "operator") {
      res.status(403).json({ ok: false, message: "Operator access required." })
      return
    }

    req.authUser = user
    next()
  } catch (error) {
    console.error("Operator auth middleware error:", error)
    res.status(500).json({ ok: false, message: "Authentication check failed." })
  }
}
