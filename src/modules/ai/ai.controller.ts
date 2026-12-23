import type { Request, Response } from "express"

import { env } from "../../config/env.js"
import { getOptionalPatient } from "../../middleware/requirePatient.js"
import { chatWithAiAssistant } from "./ai.service.js"

export async function postAiChat(req: Request, res: Response) {
  if (!env.geminiApiKey) {
    return res.status(503).json({
      ok: false,
      message: "AI Health Assistant is not configured. Please add GEMINI_API_KEY to the API environment.",
    })
  }

  const body = req.body && typeof req.body === "object" ? req.body : {}
  const message = typeof body.message === "string" ? body.message.trim() : ""

  if (!message || message.length > 1000) {
    return res.status(400).json({
      ok: false,
      message: "Please enter a symptom description or health question (1-1000 characters).",
    })
  }

  try {
    const patient = await getOptionalPatient(req)
    const data = await chatWithAiAssistant({
      message,
      history: body.history,
      lang: typeof body.lang === "string" ? body.lang : "en",
      selectedSlotId:
        typeof body.selectedSlotId === "string" && body.selectedSlotId.trim()
          ? body.selectedSlotId.trim()
          : null,
      patient,
    })
    return res.status(200).json({ ok: true, data })
  } catch (error) {
    const err = error as { status?: number; message?: string }
    if (err?.status === 429) {
      return res.status(429).json({
        ok: false,
        message: "The AI assistant is temporarily busy. Please try again in a moment.",
      })
    }
    console.error("[ai/chat] Gemini request failed:", err?.message || error)
    if (err?.status === 503) {
      return res.status(503).json({
        ok: false,
        message: "The AI assistant is experiencing high demand right now. Please try again in a moment.",
      })
    }
    return res.status(502).json({
      ok: false,
      message: "Unable to reach the AI assistant right now. Please try again later.",
    })
  }
}

export function getAiStatus(_req: Request, res: Response) {
  return res.status(200).json({
    ok: true,
    data: {
      available: Boolean(env.geminiApiKey),
      model: env.geminiModel,
    },
  })
}
