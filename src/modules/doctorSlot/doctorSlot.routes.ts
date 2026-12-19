import { Router } from "express"

import {
  getDoctorSlots,
  patchDoctorSlot,
  postDoctorSlot,
  removeDoctorSlot,
} from "./doctorSlot.controller.js"

export const doctorSlotRouter = Router()

doctorSlotRouter.get("/", getDoctorSlots)
doctorSlotRouter.post("/", postDoctorSlot)
doctorSlotRouter.patch("/:id", patchDoctorSlot)
doctorSlotRouter.delete("/:id", removeDoctorSlot)
