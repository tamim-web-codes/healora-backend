import type { Request, Response } from "express"
import Stripe from "stripe"

import { env } from "../../config/env.js"
import { db } from "../../config/database.js"
import {
  cancelPaymentCheckout,
  createPaymentCheckout,
  getCheckoutSessionStatus,
  handleStripeEvent,
  resumePaymentCheckout,
} from "./payment.service.js"

function stripeClient() {
  if (!env.stripeSecretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured")
  }
  return new Stripe(env.stripeSecretKey)
}

export async function createCheckoutSession(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  const doctorId = String(req.body?.doctorId ?? "").trim()
  const slotId = String(req.body?.slotId ?? "").trim()
  if (!doctorId || !slotId) {
    res.status(400).json({ ok: false, message: "doctorId and slotId are required." })
    return
  }

  try {
    const result = await createPaymentCheckout({
      patient: req.authUser,
      doctorId,
      slotId,
      stripe: stripeClient(),
      clientUrl: env.clientUrl,
    })
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Checkout session error:", error)
    res.status(500).json({ ok: false, message: "Unable to create payment session." })
  }
}

export async function paymentWebhook(req: Request, res: Response) {
  if (!env.stripeWebhookSecret) {
    res.status(500).json({ ok: false, message: "Stripe webhook secret is not configured." })
    return
  }

  const signature = req.headers["stripe-signature"]
  if (typeof signature !== "string") {
    res.status(400).json({ ok: false, message: "Missing Stripe signature." })
    return
  }

  let event: Stripe.Event
  try {
    event = stripeClient().webhooks.constructEvent(
      req.body,
      signature,
      env.stripeWebhookSecret
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid webhook"
    res.status(400).json({ ok: false, message })
    return
  }

  try {
    await handleStripeEvent(event)
    res.json({ received: true })
  } catch (error) {
    await db.collection("stripeEvents").deleteOne({ eventId: event.id })
    console.error("Stripe webhook processing error:", error)
    res.status(500).json({ ok: false, message: "Webhook processing failed." })
  }
}

export async function resumeCheckoutSession(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  const bookingId = String(req.body?.bookingId ?? "").trim()
  if (!bookingId) {
    res.status(400).json({ ok: false, message: "bookingId is required." })
    return
  }

  try {
    const result = await resumePaymentCheckout({
      bookingId,
      patient: req.authUser,
      stripe: stripeClient(),
      clientUrl: env.clientUrl,
    })
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Resume checkout error:", error)
    res.status(500).json({ ok: false, message: "Unable to start payment." })
  }
}

export async function verifyCheckoutSession(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  const sessionId = String(req.body?.sessionId ?? "").trim()
  if (!sessionId) {
    res.status(400).json({ ok: false, message: "sessionId is required." })
    return
  }

  try {
    const result = await getCheckoutSessionStatus({
      sessionId,
      patientId: req.authUser.id,
      stripe: stripeClient(),
    })
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Verify checkout error:", error)
    res.status(500).json({
      ok: false,
      message: "Unable to verify this payment session. Please try again.",
    })
  }
}

export async function cancelCheckoutSession(req: Request, res: Response) {
  if (!req.authUser) {
    res.status(401).json({ ok: false, message: "Authentication required." })
    return
  }

  const sessionId = String(req.body?.sessionId ?? "").trim()
  if (!sessionId) {
    res.status(400).json({ ok: false, message: "sessionId is required." })
    return
  }

  try {
    const result = await cancelPaymentCheckout({
      patientId: req.authUser.id,
      sessionId,
      stripe: stripeClient(),
    })
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Cancel checkout error:", error)
    res.status(500).json({ ok: false, message: "Unable to cancel payment session." })
  }
}
