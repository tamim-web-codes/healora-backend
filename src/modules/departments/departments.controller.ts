import type { Request, Response } from "express"

import {
  createDepartment,
  deleteDepartment,
  listDepartmentsWithCounts,
  updateDepartment,
} from "./departments.service.js"

export async function getDepartments(req: Request, res: Response) {
  try {
    const pageRaw = Number(req.query.page)
    const limitRaw = Number(req.query.limit)
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
    const limit = Number.isInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 1000)
      : 10
    const result = await listDepartmentsWithCounts({
      page,
      limit,
      search: String(req.query.search ?? "").trim(),
    })
    res.json({
      ok: true,
      data: result.departments,
      pagination: result.pagination,
    })
  } catch (error) {
    console.error("List departments error:", error)
    res.status(500).json({ ok: false, message: "Unable to load departments." })
  }
}

export async function postDepartment(req: Request, res: Response) {
  try {
    const result = await createDepartment(req.body ?? {})
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Create department error:", error)
    res.status(500).json({ ok: false, message: "Unable to create department." })
  }
}

export async function patchDepartment(req: Request, res: Response) {
  try {
    const result = await updateDepartment(String(req.params.id ?? ""), req.body ?? {})
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Update department error:", error)
    res.status(500).json({ ok: false, message: "Unable to update department." })
  }
}

export async function removeDepartment(req: Request, res: Response) {
  try {
    const result = await deleteDepartment(String(req.params.id ?? ""))
    res.status(result.status).json(result.body)
  } catch (error) {
    console.error("Delete department error:", error)
    res.status(500).json({ ok: false, message: "Unable to delete department." })
  }
}
