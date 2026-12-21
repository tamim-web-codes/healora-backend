import { Router } from "express"

import { requireAdmin } from "../../middleware/requireAdmin.js"
import {
  getDepartments,
  patchDepartment,
  postDepartment,
  removeDepartment,
} from "./departments.controller.js"

export const departmentsRouter = Router()

departmentsRouter.get("/", getDepartments)
departmentsRouter.post("/", requireAdmin, postDepartment)
departmentsRouter.patch("/:id", requireAdmin, patchDepartment)
departmentsRouter.delete("/:id", requireAdmin, removeDepartment)
