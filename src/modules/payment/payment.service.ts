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
      { $set: { stripeSessionId: session.id, updatedAt: new Date() } }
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

export async function handleStripeEvent(event: Stripe.Event) {
  const eventInsert = await db.collection("stripeEvents").updateOne(
    { eventId: event.id },
    { $setOnInsert: { eventId: event.id, type: event.type, receivedAt: new Date() } },
    { upsert: true }
  )
  if (eventInsert.upsertedCount === 0) return

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session
    if (session.payment_status !== "paid") return

    const bookingId = String(session.metadata?.bookingId ?? "")
    if (!ObjectId.isValid(bookingId)) return

    const booking = await db.collection("bookings").findOne({ _id: new ObjectId(bookingId) })
    if (!booking) return
    if (booking.paymentStatus === "paid" && booking.bookingStatus === "confirmed") return

    const paidAmount = Number(session.amount_total ?? 0) / 100
    if (Math.abs(paidAmount - Number(booking.amount)) > 0.001) {
      await db.collection("bookings").updateOne(
        { _id: booking._id },
        { $set: { paymentStatus: "amount_mismatch", bookingStatus: "cancelled", updatedAt: new Date() } }
      )
      return
    }

    await db.collection("bookings").updateOne(
      { _id: booking._id },
      {
        $set: {
          bookingStatus: "confirmed",
          paymentStatus: "paid",
          stripePaymentIntentId: String(session.payment_intent ?? ""),
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      }
    )
    await db.collection("doctorSlots").updateOne(
      { _id: new ObjectId(String(booking.slotId)), status: { $in: ["reserved", "available"] } },
      { $set: { status: "booked", bookedAt: new Date() }, $unset: { reservedAt: "", reservedBy: "" } }
    )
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
