import type Stripe from "stripe"
import { ObjectId } from "mongodb"

import { db } from "../../config/database.js"
import type { AuthUser } from "../../middleware/requirePatient.js"

type CheckoutInput = {
  patient: AuthUser
  doctorId: string
  slotId: string
  stripe: Stripe
  clientUrl: string
}

export async function createPaymentCheckout(input: CheckoutInput) {
  if (!ObjectId.isValid(input.slotId)) {
    return { status: 404, body: { ok: false, message: "Slot not found." } }
  }

  const slotCollection = db.collection("doctorSlots")
  const slot = await slotCollection.findOne({
    _id: new ObjectId(input.slotId),
    doctorId: input.doctorId,
  })
  if (!slot) {
    return { status: 404, body: { ok: false, message: "Slot not found." } }
  }
  if (slot.status !== "available") {
    return { status: 409, body: { ok: false, message: "This slot is no longer available." } }
  }

  const doctor = await db.collection("doctors").findOne({
    userId: input.doctorId,
    isVerified: true,
    isSuspended: { $ne: true },
  })
  if (!doctor) {
    return { status: 404, body: { ok: false, message: "Doctor not found or not verified." } }
  }

  const fee = Number(slot.fee)
  if (!Number.isFinite(fee) || fee <= 0) {
    return { status: 400, body: { ok: false, message: "Invalid slot price." } }
  }

  const reservation = await slotCollection.findOneAndUpdate(
    { _id: new ObjectId(input.slotId), status: "available" },
    { $set: { status: "reserved", reservedAt: new Date(), reservedBy: input.patient.id } },
    { returnDocument: "after" }
  )
  if (!reservation) {
    return { status: 409, body: { ok: false, message: "This slot is no longer available." } }
  }

  const now = new Date()
  let bookingId: ObjectId
  try {
    const booking = await db.collection("bookings").insertOne({
      patientId: input.patient.id,
      patientName: input.patient.name,
      patientEmail: input.patient.email,
      doctorId: input.doctorId,
      doctorName: String(slot.doctorName ?? doctor.name ?? ""),
      slotId: input.slotId,
      date: String(slot.date),
      startTime: String(slot.startTime),
      endTime: String(slot.endTime),
      mode: String(slot.mode),
      amount: fee,
      currency: "bdt",
      bookingStatus: "pending",
      paymentStatus: "unpaid",
      stripeSessionId: null,
      createdAt: now,
      updatedAt: now,
    })
    bookingId = booking.insertedId
  } catch (error) {
    await slotCollection.updateOne(
      { _id: new ObjectId(input.slotId), status: "reserved" },
      { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
    )
    if (error instanceof Error && error.message.includes("unique")) {
      return { status: 409, body: { ok: false, message: "This slot is already booked or reserved." } }
    }
    throw error
  }

  try {
    const session = await input.stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: input.patient.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "bdt",
            unit_amount: Math.round(fee * 100),
            product_data: {
              name: `Appointment with ${String(slot.doctorName ?? doctor.name ?? "Doctor")}`,
              description: `${slot.date} ${slot.startTime}-${slot.endTime} (${slot.mode})`,
            },
          },
        },
      ],
      success_url: `${input.clientUrl}/payments/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${input.clientUrl}/payments/cancel?session_id={CHECKOUT_SESSION_ID}`,
      metadata: {
        bookingId: bookingId.toString(),
        patientId: input.patient.id,
        doctorId: input.doctorId,
        slotId: input.slotId,
        amount: String(fee),
      },
    })

    await db.collection("bookings").updateOne(
      { _id: bookingId },
      {
        $set: {
          stripeSessionId: session.id,
          meetLink: `https://meet.jit.si/CareSync-${bookingId.toString()}`,
          updatedAt: new Date(),
        },
      }
    )

    return {
      status: 200,
      body: { ok: true, url: session.url, bookingId: bookingId.toString() },
    }
  } catch (error) {
    await db.collection("bookings").deleteOne({ _id: bookingId })
    await slotCollection.updateOne(
      { _id: new ObjectId(input.slotId), status: "reserved" },
      { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
    )
    throw error
  }
}

/**
 * Resume payment for an EXISTING booking (e.g. from the patient payment
 * history page). Unlike createPaymentCheckout this never creates a new
 * booking, and it accepts a slot that is already reserved by the same patient.
 */
export async function resumePaymentCheckout(input: {
  bookingId: string
  patient: AuthUser
  stripe: Stripe
  clientUrl: string
}) {
  if (!ObjectId.isValid(input.bookingId)) {
    return { status: 404, body: { ok: false, message: "Booking not found." } }
  }

  const booking = await db.collection("bookings").findOne({
    _id: new ObjectId(input.bookingId),
    patientId: input.patient.id,
  })
  if (!booking) {
    return { status: 404, body: { ok: false, message: "Booking not found." } }
  }
  if (String(booking.paymentStatus) === "paid") {
    return { status: 409, body: { ok: false, message: "This booking is already paid." } }
  }
  if (String(booking.bookingStatus) === "cancelled") {
    return { status: 409, body: { ok: false, message: "This booking is cancelled." } }
  }

  const slotId = String(booking.slotId ?? "")
  if (!ObjectId.isValid(slotId)) {
    return { status: 404, body: { ok: false, message: "Slot not found." } }
  }

  const slotCollection = db.collection("doctorSlots")
  const slot = await slotCollection.findOne({
    _id: new ObjectId(slotId),
    doctorId: String(booking.doctorId),
  })
  if (!slot) {
    return { status: 404, body: { ok: false, message: "Slot not found." } }
  }

  const slotStatus = String(slot.status)
  const reservedByMe =
    slotStatus === "reserved" && String(slot.reservedBy ?? "") === input.patient.id
  if (
    slotStatus === "booked" ||
    (slotStatus === "reserved" && !reservedByMe)
  ) {
    return {
      status: 409,
      body: { ok: false, message: "This slot is no longer available." },
    }
  }

  const fee = Number(booking.amount)
  if (!Number.isFinite(fee) || fee <= 0) {
    return { status: 400, body: { ok: false, message: "Invalid booking amount." } }
  }

  if (slotStatus === "available") {
    await slotCollection.updateOne(
      { _id: new ObjectId(slotId), status: "available" },
      { $set: { status: "reserved", reservedAt: new Date(), reservedBy: input.patient.id } }
    )
  }

  const oldSessionId = booking.stripeSessionId
    ? String(booking.stripeSessionId)
    : ""
  if (oldSessionId) {
    try {
      const oldSession = await input.stripe.checkout.sessions.retrieve(oldSessionId)
      if (oldSession.status === "open") {
        await input.stripe.checkout.sessions.expire(oldSessionId)
      }
    } catch {
      // An expired/missing session is fine — we only want one active checkout.
    }
  }

  const bookingIdText = booking._id.toString()
  try {
    const session = await input.stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: input.patient.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "bdt",
            unit_amount: Math.round(fee * 100),
            product_data: {
              name: `Appointment with ${String(booking.doctorName ?? "Doctor")}`,
              description: `${String(booking.date ?? "")} ${String(booking.startTime ?? "")}-${String(booking.endTime ?? "")} (${String(booking.mode ?? "Online")})`,
            },
          },
        },
      ],
      success_url: `${input.clientUrl}/payments/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${input.clientUrl}/payments/cancel?session_id={CHECKOUT_SESSION_ID}`,
      metadata: {
        bookingId: bookingIdText,
        patientId: input.patient.id,
        doctorId: String(booking.doctorId ?? ""),
        slotId,
        amount: String(fee),
      },
    })

    await db.collection("bookings").updateOne(
      { _id: booking._id },
      {
        $set: {
          stripeSessionId: session.id,
          meetLink: `https://meet.jit.si/CareSync-${bookingIdText}`,
          updatedAt: new Date(),
        },
      }
    )

    return {
      status: 200,
      body: { ok: true, url: session.url, bookingId: bookingIdText },
    }
  } catch (error) {
    if (slotStatus === "available") {
      await slotCollection.updateOne(
        { _id: new ObjectId(slotId), status: "reserved" },
        { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
      )
    }
    throw error
  }
}

export type PaidCheckoutConfirmation = {
  ok: boolean
  bookingId?: string
  transactionId?: string
  reason?: string
}

/**
 * Single idempotent source of truth for a paid checkout.
 * Called by the Stripe webhook AND by the success-page verification route so
 * a booking is confirmed even if the webhook was never delivered (e.g. local
 * development without `stripe listen`).
 */
export async function confirmPaidCheckoutSession(
  session: Stripe.Checkout.Session
): Promise<PaidCheckoutConfirmation> {
  if (session.payment_status !== "paid") {
    return { ok: false, reason: "payment_not_paid" }
  }

  const bookingId = String(session.metadata?.bookingId ?? "")
  if (!ObjectId.isValid(bookingId)) {
    return { ok: false, reason: "invalid_booking_reference" }
  }

  const booking = await db.collection("bookings").findOne({
    _id: new ObjectId(bookingId),
  })
  if (!booking) {
    return { ok: false, reason: "booking_not_found" }
  }

  const transactionId =
    String(session.payment_intent ?? "") ||
    String(booking.stripePaymentIntentId ?? "")

  if (booking.paymentStatus === "paid" && booking.bookingStatus === "confirmed") {
    return { ok: true, bookingId, transactionId }
  }

  const paidAmount = Number(session.amount_total ?? 0) / 100
  if (Math.abs(paidAmount - Number(booking.amount)) > 0.001) {
    await db.collection("bookings").updateOne(
      { _id: booking._id },
      {
        $set: {
          paymentStatus: "amount_mismatch",
          bookingStatus: "cancelled",
          updatedAt: new Date(),
        },
      }
    )
    return { ok: false, bookingId, reason: "amount_mismatch" }
  }

  await db.collection("bookings").updateOne(
    { _id: booking._id },
    {
      $set: {
        bookingStatus: "confirmed",
        paymentStatus: "paid",
        stripePaymentIntentId: transactionId,
        transactionId,
        paidAt: new Date(),
        updatedAt: new Date(),
      },
    }
  )
  await db.collection("doctorSlots").updateOne(
    { _id: new ObjectId(String(booking.slotId)), status: { $in: ["reserved", "available"] } },
    { $set: { status: "booked", bookedAt: new Date() }, $unset: { reservedAt: "", reservedBy: "" } }
  )

  return { ok: true, bookingId, transactionId }
}

export async function handleStripeEvent(event: Stripe.Event) {
  const eventInsert = await db.collection("stripeEvents").updateOne(
    { eventId: event.id },
    { $setOnInsert: { eventId: event.id, type: event.type, receivedAt: new Date() } },
    { upsert: true }
  )
  if (eventInsert.upsertedCount === 0) return

  if (event.type === "checkout.session.completed") {
    await confirmPaidCheckoutSession(event.data.object as Stripe.Checkout.Session)
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session
    const bookingId = String(session.metadata?.bookingId ?? "")
    if (!ObjectId.isValid(bookingId)) return

    const booking = await db.collection("bookings").findOne({ _id: new ObjectId(bookingId) })
    if (!booking || booking.paymentStatus === "paid") return

    await db.collection("bookings").updateOne(
      { _id: booking._id },
      { $set: { bookingStatus: "cancelled", paymentStatus: "cancelled", updatedAt: new Date() } }
    )
    await db.collection("doctorSlots").updateOne(
      { _id: new ObjectId(String(booking.slotId)), status: "reserved" },
      { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
    )
  }
}

export async function cancelPaymentCheckout(input: {
  patientId: string
  sessionId: string
  stripe: Stripe
}) {
  const booking = await db.collection("bookings").findOne({
    stripeSessionId: input.sessionId,
    patientId: input.patientId,
  })
  if (!booking) {
    return { status: 404, body: { ok: false, message: "Booking not found." } }
  }
  if (booking.paymentStatus === "paid") {
    return { status: 409, body: { ok: false, message: "This booking is already paid." } }
  }

  const session = await input.stripe.checkout.sessions.retrieve(input.sessionId)
  if (session.status === "open") {
    await input.stripe.checkout.sessions.expire(input.sessionId)
  }

  await db.collection("bookings").updateOne(
    { _id: booking._id },
    { $set: { bookingStatus: "cancelled", paymentStatus: "cancelled", updatedAt: new Date() } }
  )
  await db.collection("doctorSlots").updateOne(
    { _id: new ObjectId(String(booking.slotId)), status: "reserved" },
    { $set: { status: "available" }, $unset: { reservedAt: "", reservedBy: "" } }
  )

  return { status: 200, body: { ok: true, message: "Payment cancelled." } }
}

/**
 * Used by /payments/success to verify the redirect with Stripe itself.
 * A browser redirect is NOT proof of payment — only `payment_status: "paid"`
 * from Stripe is. We also confirm here as a fallback when the webhook was
 * missed, and return the transaction id for the receipt page.
 */
export async function getCheckoutSessionStatus(input: {
  sessionId: string
  patientId: string
  stripe: Stripe
}) {
  const session = await input.stripe.checkout.sessions.retrieve(input.sessionId)
  const bookingId = String(session.metadata?.bookingId ?? "")
  const sessionPatientId = String(session.metadata?.patientId ?? "")

  if (!ObjectId.isValid(bookingId)) {
    return {
      status: 404,
      body: { ok: false, message: "No booking is linked to this payment session." },
    }
  }
  if (sessionPatientId && sessionPatientId !== input.patientId) {
    return {
      status: 403,
      body: { ok: false, message: "This payment does not belong to your account." },
    }
  }

  const booking = await db.collection("bookings").findOne({
    _id: new ObjectId(bookingId),
    patientId: input.patientId,
  })
  if (!booking) {
    return { status: 404, body: { ok: false, message: "Booking not found." } }
  }

  if (session.payment_status === "paid") {
    await confirmPaidCheckoutSession(session)
  }

  const latest = await db.collection("bookings").findOne({ _id: booking._id })
  const transactionId =
    String(latest?.stripePaymentIntentId ?? "") ||
    String(session.payment_intent ?? "")

  return {
    status: 200,
    body: {
      ok: true,
      sessionId: session.id,
      bookingId,
      paymentStatus: String(latest?.paymentStatus ?? "unpaid"),
      bookingStatus: String(latest?.bookingStatus ?? "pending"),
      transactionId: transactionId || null,
      amount: Number(latest?.amount ?? 0),
      currency: String(latest?.currency ?? "bdt"),
    },
  }
}
