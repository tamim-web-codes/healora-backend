import { Router } from "express"

import { getAiStatus, postAiChat } from "./ai.controller.js"

export const aiRouter = Router()

aiRouter.get("/status", getAiStatus)
aiRouter.post("/chat", postAiChat)
