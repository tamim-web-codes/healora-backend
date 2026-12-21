import { Router } from "express"

import { requireOperator } from "../../middleware/requireOperator.js"
import { getOperatorAnalyticsHandler } from "./analytics.controller.js"

export const analyticsRouter = Router()

analyticsRouter.use(requireOperator)
analyticsRouter.get("/operator", getOperatorAnalyticsHandler)
