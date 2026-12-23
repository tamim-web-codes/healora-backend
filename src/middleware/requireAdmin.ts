import type { NextFunction, Request, Response } from "express"

import { resolveAuthUser, type AuthUser } from "../auth/resolveAuthUser.js"

export type { AuthUser }

declare module "express-serve-static-core" {
  interface Request {
    authUser?: AuthUser
  }
}

export async function requireAdmin(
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

    if (user.role !== "admin") {
      res.status(403).json({ ok: false, message: "Admin access required." })
      return
    }

    req.authUser = user
    next()
  } catch (error) {
    console.error("Admin auth middleware error:", error)
    res.status(500).json({ ok: false, message: "Authentication check failed." })
  }
}
