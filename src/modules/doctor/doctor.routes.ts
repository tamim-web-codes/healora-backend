import { Router } from "express"
import {
  getDoctorProfileById,
  getDoctorDetailsById,
  getDoctorProfiles,
  postDoctorProfile,
} from "./doctor.controller.js"
import { requireOperator } from "../../middleware/requireOperator.js"

export const doctorRouter = Router()

// Profile creation/update requires an authenticated operator (JWT/session).
doctorRouter.post("/", requireOperator, postDoctorProfile)
doctorRouter.get("/", getDoctorProfiles)
doctorRouter.get("/:userId/details", getDoctorDetailsById)
doctorRouter.get("/:userId", getDoctorProfileById)
