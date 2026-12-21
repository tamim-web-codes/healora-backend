import { Router } from "express"

import { requireOperator } from "../../middleware/requireOperator.js"
import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getAdminAnalyticsHandler,
  getOperatorAnalyticsHandler,
} from "./analytics.controller.js"

export const analyticsRouter = Router()

analyticsRouter.get("/operator", requireOperator, getOperatorAnalyticsHandler)
analyticsRouter.get("/admin", requireAdmin, getAdminAnalyticsHandler)
