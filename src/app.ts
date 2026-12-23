import helmet from "helmet"
import rateLimit from "express-rate-limit"
import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
import { aiRouter } from "./modules/ai/ai.routes.js"
import { adminRouter } from "./modules/admin/admin.routes.js"
import { analyticsRouter } from "./modules/analytics/analytics.routes.js"
import { departmentsRouter } from "./modules/departments/departments.routes.js"
import { appointmentsRouter } from "./modules/appointments/appointments.routes.js"
import { doctorRouter } from "./modules/doctor/doctor.routes.js"
import { doctorSlotRouter } from "./modules/doctorSlot/doctorSlot.routes.js"
import { engagementRouter } from "./modules/engagement/engagement.routes.js"
import { operatorQueueRouter } from "./modules/operatorQueue/operatorQueue.routes.js"
import { paymentWebhook } from "./modules/payment/payment.controller.js"
import { paymentRouter } from "./modules/payment/payment.routes.js"

export const app = express()

app.set("trust proxy", 1)
app.disable("x-powered-by")
app.use(helmet())
app.use(cors({ origin: env.clientUrl, credentials: true }))

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Too many requests. Please try again later." },
})

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Too many AI requests. Please slow down and try again." },
})

const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Too many payment requests. Please try again later." },
})

app.use("/api", apiLimiter)

app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  paymentWebhook
)

app.use(express.json({ limit: "200kb" }))

app.get("/", (_req, res) => {
  res.json({ ok: true, message: "Healora Health API is running." })
})

app.use("/api/ai/chat", aiLimiter)
app.use("/api/ai", aiRouter)
app.use("/api/analytics", analyticsRouter)
app.use("/api/appointments", appointmentsRouter)
app.use("/api/departments", departmentsRouter)
app.use("/api/doctor-slots", doctorSlotRouter)
app.use("/api/doctors", doctorRouter)
app.use("/api/patients", engagementRouter)
app.use("/api/operator/patients", operatorQueueRouter)
app.use("/api/admin", adminRouter)
app.use("/api/payments", paymentLimiter, paymentRouter)
