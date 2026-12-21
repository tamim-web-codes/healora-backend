import { Router } from "express"

import { requireOperator } from "../../middleware/requireOperator.js"
import { getOperatorQueue, postDoctorFeedback } from "./operatorQueue.controller.js"

export const operatorQueueRouter = Router()

operatorQueueRouter.use(requireOperator)
operatorQueueRouter.get("/", getOperatorQueue)
operatorQueueRouter.post("/:bookingId/feedback", postDoctorFeedback)
