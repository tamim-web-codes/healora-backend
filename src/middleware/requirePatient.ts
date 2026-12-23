import type { NextFunction, Request, Response } from "express"

import { resolveAuthUser, type AuthUser } from "../auth/resolveAuthUser.js"

export type { AuthUser }

/**
 * Resolves the authenticated patient from a JWT (Bearer) or BetterAuth session
 * without rejecting unauthenticated requests. Used by routes that work publicly
 * but need the patient identity for actions such as booking.
 */
export async function getOptionalPatient(req: Request): Promise<AuthUser | null> {
  const user = await resolveAuthUser(req)
  if (!user || user.role !== "patient") return null
  return user
}

export async function requirePatient(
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
    if (user.role !== "patient") {
      res.status(403).json({ ok: false, message: "Only patients can perform this action." })
      return
    }

    req.authUser = user
    next()
  } catch (error) {
    console.error("Patient auth middleware error:", error)
    res.status(500).json({ ok: false, message: "Authentication check failed." })
  }
}
