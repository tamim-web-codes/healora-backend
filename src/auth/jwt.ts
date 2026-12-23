import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose"

import { env } from "../config/env.js"

export type JwtAuthUser = {
  id: string
  name: string
  email: string
  role: string
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null

function getJwks() {
  if (!jwks) {
    const jwksUrl = new URL("/api/auth/jwks", env.betterAuthUrl)
    jwks = createRemoteJWKSet(jwksUrl)
  }
  return jwks
}

function readString(payload: JWTPayload, key: string) {
  const value = payload[key]
  return typeof value === "string" ? value : ""
}

export function extractBearerToken(authorization: string | undefined) {
  if (!authorization?.toLowerCase().startsWith("bearer ")) return null
  const token = authorization.slice(7).trim()
  return token || null
}

/**
 * Verifies a BetterAuth-issued JWT (signed with the auth server's JWKS).
 * Returns a normalized auth user when the token is valid, otherwise null.
 */
export async function verifyAuthJwt(token: string): Promise<JwtAuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: env.betterAuthUrl,
      audience: env.betterAuthUrl,
    })

    const id = readString(payload, "id") || readString(payload, "sub")
    const role = readString(payload, "role")
    if (!id || !role) return null

    return {
      id,
      name: readString(payload, "name"),
      email: readString(payload, "email"),
      role,
    }
  } catch {
    return null
  }
}
