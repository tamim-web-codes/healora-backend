import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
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

app.use(cors({ origin: env.clientUrl, credentials: true }))

app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  paymentWebhook
)

app.use(express.json())

app.get("/", (_req, res) => {
  res.json({ ok: true, message: "Healora Health API is running." })
})

app.use("/api/analytics", analyticsRouter)
app.use("/api/appointments", appointmentsRouter)
app.use("/api/departments", departmentsRouter)
app.use("/api/doctor-slots", doctorSlotRouter)
app.use("/api/doctors", doctorRouter)
app.use("/api/patients", engagementRouter)
app.use("/api/operator/patients", operatorQueueRouter)
app.use("/api/admin", adminRouter)
app.use("/api/payments", paymentRouter)
