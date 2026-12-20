import { Router } from "express"

import { requirePatient } from "../../middleware/requirePatient.js"
import { cancelCheckoutSession, createCheckoutSession } from "./payment.controller.js"

export const paymentRouter = Router()

paymentRouter.post("/checkout-session", requirePatient, createCheckoutSession)
paymentRouter.post("/cancel-session", requirePatient, cancelCheckoutSession)
