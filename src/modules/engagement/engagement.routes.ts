import { Router } from "express"

import { requirePatient } from "../../middleware/requirePatient.js"
import {
  deleteSavedSpecialist,
  getPatientRating,
  getSavedSpecialists,
  postPatientRating,
  postSavedSpecialist,
} from "./engagement.controller.js"

export const engagementRouter = Router()

engagementRouter.get("/saved-specialists", requirePatient, getSavedSpecialists)
engagementRouter.post("/saved-specialists", requirePatient, postSavedSpecialist)
engagementRouter.delete(
  "/saved-specialists/:doctorId",
  requirePatient,
  deleteSavedSpecialist
)

engagementRouter.get("/ratings", requirePatient, getPatientRating)
engagementRouter.post("/ratings", requirePatient, postPatientRating)
