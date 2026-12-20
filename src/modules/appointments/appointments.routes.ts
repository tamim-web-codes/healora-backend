import { Router } from "express"

import { requirePatient } from "../../middleware/requirePatient.js"
import { cancelPatientBooking, getPatientAppointments } from "./appointments.controller.js"

export const appointmentsRouter = Router()

appointmentsRouter.get("/", requirePatient, getPatientAppointments)
appointmentsRouter.post("/:id/cancel", requirePatient, cancelPatientBooking)
