import type { NextFunction, Request, Response } from "express"
import { ObjectId } from "mongodb"

import { db } from "../config/database.js"

type SessionDoc = {
  token: string
  userId: ObjectId | string
  expiresAt: Date
}

type UserDoc = {
  _id: ObjectId | string
  id?: string
  name?: string
  email?: string
  role?: string
}

export type AuthUser = {
  id: string
  name: string
  email: string
  role: string
}

declare module "express-serve-static-core" {
  interface Request {
    authUser?: AuthUser
  }
}

function parseCookies(cookieHeader: string | undefined) {
  const cookies = new Map<string, string>()
  if (!cookieHeader) return cookies

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=")
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const rawValue = part.slice(idx + 1).trim()
    if (!key) continue
    cookies.set(key, decodeURIComponent(rawValue))
  }
  return cookies
}

function extractSessionToken(req: Request) {
  const authHeader = req.headers.authorization
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim()
    if (token) return token.split(".")[0]
  }

  const cookies = parseCookies(req.headers.cookie)
  const raw =
    cookies.get("__Secure-better-auth.session_token") ??
    cookies.get("better-auth.session_token")
  return raw ? raw.split(".")[0] : null
}

export async function requirePatient(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractSessionToken(req)
    if (!token) {
      res.status(401).json({ ok: false, message: "Authentication required." })
      return
    }

    const session = await db.collection<SessionDoc>("session").findOne({
      token,
      expiresAt: { $gt: new Date() },
    })
    if (!session) {
      res.status(401).json({ ok: false, message: "Invalid or expired session." })
      return
    }

    const userIdRaw = String(session.userId)
    const filters: Record<string, unknown>[] = [
      { _id: session.userId },
      { id: userIdRaw },
    ]
    if (ObjectId.isValid(userIdRaw)) {
      filters.push({ _id: new ObjectId(userIdRaw) })
    }

    const user = await db.collection<UserDoc>("user").findOne({
      $or: filters,
    })
    if (!user) {
      res.status(401).json({ ok: false, message: "Authenticated user not found." })
      return
    }
    if (user.role !== "patient") {
      res.status(403).json({ ok: false, message: "Only patients can perform this action." })
      return
    }

    req.authUser = {
      id: String(user._id),
      name: String(user.name ?? ""),
      email: String(user.email ?? ""),
      role: "patient",
    }
    next()
  } catch (error) {
    console.error("Patient auth middleware error:", error)
    res.status(500).json({ ok: false, message: "Authentication check failed." })
  }
}
