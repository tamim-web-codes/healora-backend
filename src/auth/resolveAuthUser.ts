import type { Request } from "express"
import { ObjectId } from "mongodb"

import { db } from "../config/database.js"
import { extractBearerToken, verifyAuthJwt, type JwtAuthUser } from "../auth/jwt.js"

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

export type AuthUser = JwtAuthUser

function parseCookies(cookieHeader: string | undefined) {
  const cookies = new Map<string, string>()
  if (!cookieHeader) return cookies

  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=")
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const rawValue = part.slice(idx + 1).trim()
    if (!key) continue
    try {
      cookies.set(key, decodeURIComponent(rawValue))
    } catch {
      cookies.set(key, rawValue)
    }
  }
  return cookies
}

function extractSessionToken(req: Request) {
  const cookies = parseCookies(req.headers.cookie)
  const raw =
    cookies.get("__Secure-better-auth.session_token") ??
    cookies.get("better-auth.session_token")
  return raw ? raw.split(".")[0] : null
}

async function resolveSessionUser(token: string): Promise<AuthUser | null> {
  const session = await db.collection<SessionDoc>("session").findOne({
    token,
    expiresAt: { $gt: new Date() },
  })
  if (!session) return null

  const userIdRaw = String(session.userId)
  const filters: Record<string, unknown>[] = [
    { _id: session.userId },
    { id: userIdRaw },
  ]
  if (ObjectId.isValid(userIdRaw)) {
    filters.push({ _id: new ObjectId(userIdRaw) })
  }

  const user = await db.collection<UserDoc>("user").findOne({ $or: filters })
  if (!user) return null

  return {
    id: String(user._id),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: String(user.role ?? ""),
  }
}

/**
 * Resolves the authenticated user from either:
 *  - a signed BetterAuth JWT (Authorization: Bearer <jwt>), OR
 *  - a BetterAuth session cookie (fallback for browser sessions).
 */
export async function resolveAuthUser(req: Request): Promise<AuthUser | null> {
  const bearer = extractBearerToken(req.headers.authorization)
  if (bearer) {
    // Signed JWT (preferred, satisfies JWT challenge) or a raw session token
    // passed as Bearer for backward compatibility.
    const jwtUser = await verifyAuthJwt(bearer)
    if (jwtUser) return jwtUser
    return resolveSessionUser(bearer)
  }

  const sessionToken = extractSessionToken(req)
  if (!sessionToken) return null
  return resolveSessionUser(sessionToken)
}
