import { GoogleGenAI, ThinkingLevel, type Content } from "@google/genai"
import Stripe from "stripe"

import { db } from "../../config/database.js"
import { env } from "../../config/env.js"
import type { AuthUser } from "../../middleware/requirePatient.js"
import { createPaymentCheckout } from "../payment/payment.service.js"
import {
  buildSystemInstruction,
  loadPlatformContext,
  type AvailableSlot,
  type SpecialistSuggestion,
} from "./ai.knowledge.js"

export type { SpecialistSuggestion }

export type ChatTurn = {
  role: "user" | "assistant"
  content: string
}

export type BookingSelection = {
  slotId: string
  doctorId: string
  doctorName: string
  department: string
  date: string
  startTime: string
  endTime: string
  fee: number
  mode: "In-Person" | "Online"
}

export type AiChatResult = {
  intent:
    | "symptom_triage"
    | "platform_question"
    | "slot_inquiry"
    | "book_slot"
    | "general_health"
    | "off_topic"
  reply: string
  recommendedDepartment: string | null
  reason: string
  urgency: "routine" | "soon" | "emergency"
  disclaimer: string
  specialists: SpecialistSuggestion[]
  slotOptions: BookingSelection[]
  slot: BookingSelection | null
  checkoutUrl: string | null
  bookingId: string | null
  loginRequired: boolean
  bookingError: string | null
  model: string
}

type ModelPayload = {
  intent?: unknown
  reply?: unknown
  recommendedDepartment?: unknown
  reason?: unknown
  urgency?: unknown
  specialistIds?: unknown
  disclaimer?: unknown
  booking?: unknown
  slotOptions?: unknown
}

const MAX_HISTORY_TURNS = 6
const MAX_MESSAGE_LENGTH = 1000
const MAX_TURN_LENGTH = 500
const MAX_SPECIALISTS = 3
const MAX_SLOT_OPTIONS = 5

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    intent: {
      type: "string",
      enum: [
        "symptom_triage",
        "platform_question",
        "slot_inquiry",
        "book_slot",
        "general_health",
        "off_topic",
      ],
      description: "The classified intent of the user's latest message.",
    },
    reply: {
      type: "string",
      description:
        "Empathetic, concise answer in the same language as the user's message (2-6 sentences). Never diagnose or prescribe medication.",
    },
    recommendedDepartment: {
      type: ["string", "null"],
      description:
        "Exact name of one department from AVAILABLE DEPARTMENTS for symptom messages, or null.",
    },
    reason: {
      type: "string",
      description:
        "Short explanation for symptom department recommendation, e.g. 'Based on your symptoms, consulting a Cardiologist is recommended.'",
    },
    urgency: {
      type: "string",
      enum: ["routine", "soon", "emergency"],
      description: "Triage urgency level based on red-flag symptoms.",
    },
    specialistIds: {
      type: "array",
      items: { type: "string" },
      description:
        "Up to 3 userId values copied verbatim from AVAILABLE SPECIALISTS. Never invent IDs.",
    },
    disclaimer: {
      type: "string",
      description:
        "Safety disclaimer in the user's language stating that AI guidance does not replace professional medical advice.",
    },
    booking: {
      type: "object",
      properties: {
        doctorId: { type: ["string", "null"] },
        slotId: { type: ["string", "null"] },
        date: { type: ["string", "null"] },
        startTime: { type: ["string", "null"] },
        mode: { type: ["string", "null"] },
      },
      required: ["doctorId", "slotId", "date", "startTime", "mode"],
      additionalProperties: false,
    },
    slotOptions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          slotId: { type: "string" },
          doctorId: { type: "string" },
          doctorName: { type: "string" },
          department: { type: "string" },
          date: { type: "string" },
          startTime: { type: "string" },
          endTime: { type: "string" },
          fee: { type: "number" },
          mode: { type: "string" },
        },
        required: ["slotId", "doctorId", "date", "startTime"],
        additionalProperties: false,
      },
      description:
        "Up to 5 real slots copied verbatim from AVAILABLE SLOTS so the patient can choose one.",
    },
  },
  required: [
    "intent",
    "reply",
    "recommendedDepartment",
    "reason",
    "urgency",
    "specialistIds",
    "disclaimer",
    "booking",
    "slotOptions",
  ],
  additionalProperties: false,
}

const DEFAULT_DISCLAIMER_EN =
  "This AI guidance is for initial information only and does not replace professional medical advice, diagnosis, or treatment. In an emergency, contact your local emergency helpline immediately."

const DEFAULT_DISCLAIMER_BN =
  "এই AI পরামর্শ শুধু প্রাথমিক তথ্যের জন্য; এটি পেশাদার চিকিৎসকের পরামর্শ, রোগ নির্ণয় বা চিকিৎসার বিকল্প নয়। জরুরি পরিস্থিতিতে অবিলম্বে স্থানীয় জরুরি হেল্পলাইনে যোগাযোগ করুন।"

function asText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback
}

function asNullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function sanitizeTurns(history: unknown): ChatTurn[] {
  if (!Array.isArray(history)) return []
  const turns: ChatTurn[] = []
  for (const raw of history.slice(-MAX_HISTORY_TURNS * 2)) {
    if (!raw || typeof raw !== "object") continue
    const item = raw as Record<string, unknown>
    const role = item.role === "user" || item.role === "assistant" ? item.role : null
    const content = asText(item.content).slice(0, MAX_TURN_LENGTH)
    if (role && content) turns.push({ role, content })
  }
  return turns.slice(-MAX_HISTORY_TURNS * 2)
}

function toBookingSelection(slot: AvailableSlot): BookingSelection {
  return {
    slotId: slot.slotId,
    doctorId: slot.doctorId,
    doctorName: slot.doctorName,
    department: slot.department,
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    fee: slot.fee,
    mode: slot.mode,
  }
}

function slotMatches(
  slot: AvailableSlot,
  filters: { doctorId?: string | null; date?: string | null; startTime?: string | null; mode?: string | null }
) {
  if (filters.doctorId && slot.doctorId !== filters.doctorId) return false
  if (filters.date && slot.date !== filters.date) return false
  if (filters.startTime && slot.startTime !== filters.startTime) return false
  if (filters.mode && slot.mode.toLowerCase() !== filters.mode.toLowerCase()) return false
  return true
}

function parseModelText(text: string | null | undefined): ModelPayload | null {
  if (!text) return null
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
  try {
    const parsed: unknown = JSON.parse(cleaned)
    return parsed && typeof parsed === "object" ? (parsed as ModelPayload) : null
  } catch {
    return null
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isTransientUpstreamError(error: unknown) {
  const status = (error as { status?: number })?.status
  return status === 429 || status === 503
}

async function generateWithResilience(input: {
  client: GoogleGenAI
  contents: Content[]
  systemInstruction: string
}): Promise<{ text: string | null | undefined; model: string }> {
  const generate = async (model: string) =>
    input.client.models.generateContent({
      model,
      contents: input.contents,
      config: {
        systemInstruction: input.systemInstruction,
        temperature: 0.3,
        maxOutputTokens: 1100,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseJsonSchema: RESPONSE_SCHEMA,
      },
    })

  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await generate(env.geminiModel)
      return { text: response.text, model: env.geminiModel }
    } catch (error) {
      lastError = error
      if (!isTransientUpstreamError(error)) throw error
      if (attempt === 0) await sleep(900)
    }
  }

  if (env.geminiFallbackModel && env.geminiFallbackModel !== env.geminiModel) {
    try {
      const response = await generate(env.geminiFallbackModel)
      return { text: response.text, model: env.geminiFallbackModel }
    } catch (error) {
      if (!isTransientUpstreamError(error)) throw error
      lastError = error
    }
  }

  throw lastError
}

function emptyResult(overrides: Partial<AiChatResult>): AiChatResult {
  return {
    intent: "platform_question",
    reply: "",
    recommendedDepartment: null,
    reason: "",
    urgency: "routine",
    disclaimer: DEFAULT_DISCLAIMER_EN,
    specialists: [],
    slotOptions: [],
    slot: null,
    checkoutUrl: null,
    bookingId: null,
    loginRequired: false,
    bookingError: null,
    model: env.geminiModel,
    ...overrides,
  }
}

async function executeBooking(input: {
  slot: AvailableSlot
  patient: AuthUser | null
  isBengali: boolean
  context: Awaited<ReturnType<typeof loadPlatformContext>>
}): Promise<{
  slot: BookingSelection | null
  checkoutUrl: string | null
  bookingId: string | null
  loginRequired: boolean
  bookingError: string | null
  reply: string
  slotOptions: BookingSelection[]
}> {
  const selection = toBookingSelection(input.slot)
  const details = `${input.slot.doctorName} · ${input.slot.date} ${input.slot.startTime}-${input.slot.endTime} (${input.slot.mode}, ${input.slot.fee} BDT)`

  if (!input.patient) {
    return {
      slot: selection,
      checkoutUrl: null,
      bookingId: null,
      loginRequired: true,
      bookingError: null,
      reply: input.isBengali
        ? `আপনি ${details} স্লটটি বুক করতে চাচ্ছেন। বুকিং সম্পন্ন করতে প্রথমে লগইন করুন।`
        : `You selected ${details}. Please log in to complete your booking and payment.`,
      slotOptions: [],
    }
  }

  if (!env.stripeSecretKey) {
    return {
      slot: selection,
      checkoutUrl: null,
      bookingId: null,
      loginRequired: false,
      bookingError: "Payment gateway is not configured.",
      reply: input.isBengali
        ? "পেমেন্ট গেটওয়ে বর্তমানে কনফিগার করা নেই। অনুগ্রহ করে স্পেশালিস্ট পেজ থেকে পরে বুকিং করুন।"
        : "Online payment is temporarily unavailable. Please try booking from the specialist page later.",
      slotOptions: [],
    }
  }

  try {
    const result = await createPaymentCheckout({
      patient: input.patient,
      doctorId: input.slot.doctorId,
      slotId: input.slot.slotId,
      stripe: new Stripe(env.stripeSecretKey),
      clientUrl: env.clientUrl,
    })

    if (result.status === 200 && result.body.ok && result.body.url) {
      return {
        slot: selection,
        checkoutUrl: String(result.body.url),
        bookingId: result.body.bookingId ? String(result.body.bookingId) : null,
        loginRequired: false,
        bookingError: null,
        reply: input.isBengali
          ? `${input.slot.doctorName}-এর সাথে ${input.slot.date} তারিখ ${input.slot.startTime}-${input.slot.endTime} স্লটটি সংরক্ষিত হয়েছে। বুকিং নিশ্চিত করতে নিচের বাটনে ক্লিক করে পেমেন্ট সম্পন্ন করুন।`
          : `Reserved ${details} for you. Click the payment button below to confirm your appointment.`,
        slotOptions: [],
      }
    }

    const message = asText(result.body.message)
    const alternatives = input.context.availableSlots
      .filter(
        (s) =>
          s.slotId !== input.slot.slotId &&
          (s.doctorId === input.slot.doctorId || s.department === input.slot.department)
      )
      .slice(0, MAX_SLOT_OPTIONS)
      .map(toBookingSelection)

    return {
      slot: null,
      checkoutUrl: null,
      bookingId: null,
      loginRequired: false,
      bookingError: message || "This slot is no longer available.",
      reply: input.isBengali
        ? "দুঃখিত, এই স্লটটি এখন আর উপলব্ধ নেই। নিচের অন্য স্লটগুলোর মধ্যে একটি বেছে নিন।"
        : "Sorry, that slot is no longer available. Please pick one of the alternative slots below.",
      slotOptions: alternatives,
    }
  } catch (error) {
    console.error("[ai/chat] booking failed:", error instanceof Error ? error.message : error)
    return {
      slot: null,
      checkoutUrl: null,
      bookingId: null,
      loginRequired: false,
      bookingError: "Unable to initiate booking.",
      reply: input.isBengali
        ? "বুকিং শুরু করতে সমস্যা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।"
        : "We could not start the booking right now. Please try again shortly.",
      slotOptions: [],
    }
  }
}

export async function chatWithAiAssistant(input: {
  message: string
  history?: unknown
  lang?: string
  selectedSlotId?: string | null
  patient?: AuthUser | null
}): Promise<AiChatResult> {
  const message = input.message.trim().slice(0, MAX_MESSAGE_LENGTH)
  const history = sanitizeTurns(input.history)
  const isBengali = input.lang === "bn" || /[\u0980-\u09FF]/.test(message)
  const defaultDisclaimer = isBengali ? DEFAULT_DISCLAIMER_BN : DEFAULT_DISCLAIMER_EN
  const context = await loadPlatformContext()

  // Direct slot selection from the UI: deterministic, no model dependency.
  if (input.selectedSlotId) {
    const slot = context.availableSlots.find((s) => s.slotId === input.selectedSlotId)
    if (!slot) {
      return emptyResult({
        intent: "book_slot",
        reply: isBengali
          ? "এই স্লটটি আর উপলব্ধ নেই। নিচ থেকে অন্য একটি স্লট বেছে নিন।"
          : "That slot is no longer available. Please choose another slot below.",
        disclaimer: defaultDisclaimer,
        slotOptions: context.availableSlots.slice(0, MAX_SLOT_OPTIONS).map(toBookingSelection),
        bookingError: "Selected slot is not available.",
      })
    }
    const booking = await executeBooking({
      slot,
      patient: input.patient ?? null,
      isBengali,
      context,
    })
    return emptyResult({
      intent: "book_slot",
      reply: booking.reply,
      disclaimer: defaultDisclaimer,
      slot: booking.slot,
      slotOptions: booking.slotOptions,
      checkoutUrl: booking.checkoutUrl,
      bookingId: booking.bookingId,
      loginRequired: booking.loginRequired,
      bookingError: booking.bookingError,
    })
  }

  const client = new GoogleGenAI({ apiKey: env.geminiApiKey })
  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.content }],
    })),
    { role: "user", parts: [{ text: message }] },
  ]

  const { text, model: usedModel } = await generateWithResilience({
    client,
    contents,
    systemInstruction: buildSystemInstruction(context, isBengali ? "Bengali" : "English"),
  })

  const payload = parseModelText(text)
  const fallbackReply = isBengali
    ? "আপনার প্রশ্নের জন্য ধন্যবাদ। সঠিক স্বাস্থ্য পরামর্শের জন্য একজন যোগ্য চিকিৎসকের সাথে পরামর্শ করুন, অথবা Healora প্ল্যাটফর্ম সম্পর্কে জানতে support@healora.health-এ যোগাযোগ করুন।"
    : "Thank you for your message. Please consult a qualified specialist for medical advice, or email support@healora.health for platform support."

  const intentRaw = asText(payload?.intent).toLowerCase()
  const validIntents: AiChatResult["intent"][] = [
    "symptom_triage",
    "platform_question",
    "slot_inquiry",
    "book_slot",
    "general_health",
    "off_topic",
  ]
  const intent = validIntents.includes(intentRaw as AiChatResult["intent"])
    ? (intentRaw as AiChatResult["intent"])
    : "general_health"

  const rawIds = Array.isArray(payload?.specialistIds)
    ? payload.specialistIds.filter((id): id is string => typeof id === "string")
    : []
  const byId = new Map(context.specialists.map((s) => [s.userId, s]))
  const matchedSpecialists: SpecialistSuggestion[] = []
  for (const id of rawIds) {
    const found = byId.get(id)
    if (found && !matchedSpecialists.some((s) => s.userId === found.userId)) {
      matchedSpecialists.push(found)
      if (matchedSpecialists.length >= MAX_SPECIALISTS) break
    }
  }

  const rawBooking =
    payload?.booking && typeof payload.booking === "object"
      ? (payload.booking as Record<string, unknown>)
      : {}
  const filters = {
    doctorId: asNullableText(rawBooking.doctorId),
    slotId: asNullableText(rawBooking.slotId),
    date: asNullableText(rawBooking.date),
    startTime: asNullableText(rawBooking.startTime),
    mode: asNullableText(rawBooking.mode),
  }

  const urgencyRaw = asText(payload?.urgency).toLowerCase()
  const urgency: AiChatResult["urgency"] =
    urgencyRaw === "emergency" || urgencyRaw === "soon" ? urgencyRaw : "routine"

  const reply = asText(payload?.reply, fallbackReply)
  const disclaimer = asText(payload?.disclaimer, defaultDisclaimer) || defaultDisclaimer
  const recommendedDepartment = asText(payload?.recommendedDepartment) || null

  // Validate any slot options returned by the model against real available slots.
  const validSlotIds = new Set(context.availableSlots.map((s) => s.slotId))
  const presentedOptions: BookingSelection[] = []
  if (Array.isArray(payload?.slotOptions)) {
    for (const raw of payload.slotOptions) {
      if (!raw || typeof raw !== "object") continue
      const slotId = asText((raw as Record<string, unknown>).slotId)
      const slot = context.availableSlots.find((s) => s.slotId === slotId)
      if (slot && !presentedOptions.some((s) => s.slotId === slot.slotId)) {
        presentedOptions.push(toBookingSelection(slot))
        if (presentedOptions.length >= MAX_SLOT_OPTIONS) break
      }
    }
  }

  // Resolve concrete slot for booking intent.
  let selectedSlot: AvailableSlot | null = null
  if (intent === "book_slot") {
    if (filters.slotId && validSlotIds.has(filters.slotId)) {
      selectedSlot = context.availableSlots.find((s) => s.slotId === filters.slotId) ?? null
    }
    if (!selectedSlot && (filters.date || filters.startTime || filters.doctorId)) {
      const matches = context.availableSlots.filter((s) =>
        slotMatches(s, {
          doctorId: filters.doctorId,
          date: filters.date,
          startTime: filters.startTime,
          mode: filters.mode,
        })
      )
      if (matches.length === 1) selectedSlot = matches[0]
    }
  }

  if (selectedSlot) {
    const booking = await executeBooking({
      slot: selectedSlot,
      patient: input.patient ?? null,
      isBengali,
      context,
    })
    return emptyResult({
      intent: "book_slot",
      reply: booking.reply,
      recommendedDepartment,
      reason: asText(payload?.reason),
      urgency,
      disclaimer: defaultDisclaimer,
      specialists: matchedSpecialists,
      slot: booking.slot,
      slotOptions: booking.slotOptions,
      checkoutUrl: booking.checkoutUrl,
      bookingId: booking.bookingId,
      loginRequired: booking.loginRequired,
      bookingError: booking.bookingError,
      model: usedModel,
    })
  }

  // No unambiguous slot: offer real options when relevant.
  let slotOptions = presentedOptions
  if (slotOptions.length === 0 && (intent === "book_slot" || intent === "slot_inquiry")) {
    const preferred = context.availableSlots.filter((s) =>
      slotMatches(s, {
        doctorId: filters.doctorId,
        date: filters.date,
        mode: filters.mode,
      })
    )
    const byDepartment = recommendedDepartment
      ? preferred.filter((s) => s.department.toLowerCase() === recommendedDepartment!.toLowerCase())
      : []
    slotOptions = (byDepartment.length ? byDepartment : preferred)
      .slice(0, MAX_SLOT_OPTIONS)
      .map(toBookingSelection)
  }

  return emptyResult({
    intent,
    reply,
    recommendedDepartment,
    reason: asText(payload?.reason),
    urgency,
    disclaimer,
    specialists: matchedSpecialists,
    slotOptions,
    model: usedModel,
  })
}
