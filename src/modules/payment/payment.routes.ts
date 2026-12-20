import { Router } from "express"

import { requirePatient } from "../../middleware/requirePatient.js"
import {
  cancelCheckoutSession,
  createCheckoutSession,
  verifyCheckoutSession,
} from "./payment.controller.js"

export const paymentRouter = Router()

paymentRouter.post("/checkout-session", requirePatient, createCheckoutSession)
paymentRouter.post("/verify-session", requirePatient, verifyCheckoutSession)
paymentRouter.post("/cancel-session", requirePatient, cancelCheckoutSession)
