import { Router } from "express"

import { requireOperator } from "../../middleware/requireOperator.js"
import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getDoctorSlots,
  patchDoctorSlot,
  postDoctorSlot,
  removeDoctorSlot,
} from "./doctorSlot.controller.js"

export const doctorSlotRouter = Router()

// Public read (specialist details). Writes require an authenticated operator/admin.
doctorSlotRouter.get("/", getDoctorSlots)
doctorSlotRouter.post("/", requireOperator, postDoctorSlot)
doctorSlotRouter.patch("/:id", requireOperator, patchDoctorSlot)
doctorSlotRouter.delete("/:id", requireOperator, removeDoctorSlot)
