import { Router } from "express"

import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getAdminDoctors,
  getAdminBookings,
  getAdminUsers,
  patchAdminDoctorVerification,
  patchAdminUserRole,
} from "./admin.controller.js"

export const adminRouter = Router()

adminRouter.use(requireAdmin)
adminRouter.get("/doctors", getAdminDoctors)
adminRouter.patch("/doctors/:userId", patchAdminDoctorVerification)
adminRouter.get("/users", getAdminUsers)
adminRouter.patch("/users/:userId", patchAdminUserRole)
adminRouter.get("/bookings", getAdminBookings)
