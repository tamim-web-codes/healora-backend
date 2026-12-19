import { Router } from "express"

import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getAdminDoctors,
  getDoctorProfileById,
  getDoctorProfiles,
  patchAdminDoctorVerification,
  postDoctorProfile,
} from "./doctor.controller.js"

export const doctorRouter = Router()

doctorRouter.post("/", postDoctorProfile)
doctorRouter.get("/", getDoctorProfiles)
doctorRouter.get("/:userId", getDoctorProfileById)

export const adminDoctorRouter = Router()

adminDoctorRouter.use(requireAdmin)
adminDoctorRouter.get("/", getAdminDoctors)
adminDoctorRouter.patch("/:userId", patchAdminDoctorVerification)
