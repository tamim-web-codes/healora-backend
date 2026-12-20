import { Router } from "express"
import { requireOperator } from "../../middleware/requireOperator.js"

import {
  getDoctorProfileById,
  getDoctorDetailsById,
  getDoctorProfiles,
  postDoctorProfile,
  patchDoctorProfile,
} from "./doctor.controller.js"

export const doctorRouter = Router()

doctorRouter.post("/", postDoctorProfile)
doctorRouter.patch("/:userId", requireOperator, patchDoctorProfile)
doctorRouter.get("/", getDoctorProfiles)
doctorRouter.get("/:userId/details", getDoctorDetailsById)
doctorRouter.get("/:userId", getDoctorProfileById)
