import { Router } from "express"

import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getAdminDoctors,
  patchAdminDoctorVerification,
} from "./admin.controller.js"

export const adminRouter = Router()

adminRouter.use(requireAdmin)
adminRouter.get("/doctors", getAdminDoctors)
adminRouter.patch("/doctors/:userId", patchAdminDoctorVerification)
