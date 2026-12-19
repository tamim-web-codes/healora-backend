import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
import { adminDoctorRouter, doctorRouter } from "./modules/doctor/doctor.routes.js"
import { doctorSlotRouter } from "./modules/doctorSlot/doctorSlot.routes.js"

export const app = express()

app.use(cors({ origin: env.clientUrl, credentials: true }))
app.use(express.json())

app.get("/", (_req, res) => {
  res.json({ ok: true, message: "Healora Health API is running." })
})

app.use("/api/doctor-slots", doctorSlotRouter)
app.use("/api/doctors", doctorRouter)
app.use("/api/admin/doctors", adminDoctorRouter)
