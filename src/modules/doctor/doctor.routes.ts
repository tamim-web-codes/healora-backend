import { Router } from "express"

import {
  getDoctorProfileById,
  getDoctorDetailsById,
  getDoctorProfiles,
  postDoctorProfile,
} from "./doctor.controller.js"

export const doctorRouter = Router()

doctorRouter.post("/", postDoctorProfile)
doctorRouter.get("/", getDoctorProfiles)
doctorRouter.get("/:userId/details", getDoctorDetailsById)
doctorRouter.get("/:userId", getDoctorProfileById)
