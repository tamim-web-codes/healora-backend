import { ObjectId } from "mongodb"

import { db } from "../../config/database.js"

type DepartmentDoc = {
  _id: ObjectId
  name: string
  slug: string
  description?: string
  icon?: string
  createdAt?: Date
  updatedAt?: Date
}

export type DepartmentItem = {
  id: string
  name: string
  slug: string
  description: string
  icon: string
  doctorCount: number
  createdAt: string | null
  updatedAt: string | null
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
}

function toIso(value: Date | undefined) {
  return value instanceof Date ? value.toISOString() : null
}

function normalize(doc: DepartmentDoc, doctorCount = 0): DepartmentItem {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? "",
    icon: doc.icon ?? "building",
    doctorCount,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  }
}

export async function listDepartmentsWithCounts(
  options: { page: number; limit: number; search?: string } = {
    page: 1,
    limit: 10,
  }
) {
  const search = (options.search || "").trim()
  const match: Record<string, unknown> = {}
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    match.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ]
  }

  const collection = db.collection<DepartmentDoc>("departments")
  const total = await collection.countDocuments(match)
  const skip = (options.page - 1) * options.limit
  const docs = await collection
    .aggregate<DepartmentDoc & { doctorCount: number }>([
      ...(Object.keys(match).length ? [{ $match: match }] : []),
      { $sort: { name: 1 } },
      { $skip: skip },
      { $limit: options.limit },
      {
        $lookup: {
          from: "doctors",
          let: { deptName: "$name" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [
                    { $toLower: { $ifNull: ["$department", ""] } },
                    { $toLower: "$$deptName" },
                  ],
                },
              },
            },
            { $count: "count" },
          ],
          as: "doctorStats",
        },
      },
      {
        $project: {
          name: 1,
          slug: 1,
          description: 1,
          icon: 1,
          createdAt: 1,
          updatedAt: 1,
          doctorCount: {
            $ifNull: [{ $arrayElemAt: ["$doctorStats.count", 0] }, 0],
          },
        },
      },
    ])
    .toArray()

  return {
    departments: docs.map((doc) =>
      normalize(doc, Number(doc.doctorCount ?? 0))
    ),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.limit)),
    },
  }
}

export async function createDepartment(input: { name: unknown; description?: unknown; icon?: unknown }) {
  const name = String(input.name ?? "").trim()
  const description = String(input.description ?? "").trim()
  const icon = String(input.icon ?? "building").trim() || "building"
  if (name.length < 2 || name.length > 80) {
    return { status: 400, body: { ok: false, message: "Department name must be 2-80 characters." } }
  }
  if (description.length > 300) {
    return { status: 400, body: { ok: false, message: "Description is too long." } }
  }

  const existing = await db.collection("departments").findOne({
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  })
  if (existing) {
    return { status: 409, body: { ok: false, message: "This department already exists." } }
  }

  const now = new Date()
  const doc = { name, slug: slugify(name) || `department-${Date.now()}`, description, icon, createdAt: now, updatedAt: now }
  const result = await db.collection("departments").insertOne(doc)
  return {
    status: 201,
    body: { ok: true, data: normalize({ _id: result.insertedId, ...doc }, 0), message: "Department created successfully." },
  }
}

export async function updateDepartment(
  id: string,
  input: { name: unknown; description?: unknown; icon?: unknown }
) {
  if (!ObjectId.isValid(id)) {
    return { status: 404, body: { ok: false, message: "Department not found." } }
  }

  const name = String(input.name ?? "").trim()
  const description = String(input.description ?? "").trim()
  const existing = await db.collection<DepartmentDoc>("departments").findOne({ _id: new ObjectId(id) })
  if (!existing) {
    return { status: 404, body: { ok: false, message: "Department not found." } }
  }
  const icon = String(input.icon ?? "").trim() || existing.icon || "building"
  if (name.length < 2 || name.length > 80) {
    return { status: 400, body: { ok: false, message: "Department name must be 2-80 characters." } }
  }
  if (description.length > 300) {
    return { status: 400, body: { ok: false, message: "Description is too long." } }
  }

  const duplicate = await db.collection("departments").findOne({
    _id: { $ne: new ObjectId(id) },
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  })
  if (duplicate) {
    return { status: 409, body: { ok: false, message: "Another department with this name already exists." } }
  }

  const now = new Date()
  await db.collection("departments").updateOne(
    { _id: new ObjectId(id) },
    { $set: { name, slug: slugify(name) || existing.slug, description, icon, updatedAt: now } }
  )

  // Keep doctor records in sync when name changes
  if (existing.name !== name) {
    await db.collection("doctors").updateMany({ department: existing.name }, { $set: { department: name } })
  }

  const updated = await db.collection<DepartmentDoc>("departments").findOne({ _id: new ObjectId(id) })
  const doctorCount = await db.collection("doctors").countDocuments({
    department: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  })

  return {
    status: 200,
    body: {
      ok: true,
      data: updated ? normalize(updated, doctorCount) : null,
      message: "Department updated successfully.",
    },
  }
}

export async function deleteDepartment(id: string) {
  if (!ObjectId.isValid(id)) {
    return { status: 404, body: { ok: false, message: "Department not found." } }
  }

  const existing = await db.collection<DepartmentDoc>("departments").findOne({ _id: new ObjectId(id) })
  if (!existing) {
    return { status: 404, body: { ok: false, message: "Department not found." } }
  }

  const doctorCount = await db.collection("doctors").countDocuments({
    department: { $regex: `^${existing.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  })
  if (doctorCount > 0) {
    return {
      status: 409,
      body: { ok: false, message: `Cannot delete: ${doctorCount} doctor(s) are assigned to this department.` },
    }
  }

  await db.collection("departments").deleteOne({ _id: new ObjectId(id) })
  return { status: 200, body: { ok: true, message: "Department deleted successfully." } }
}
