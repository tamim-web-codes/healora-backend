import "dotenv/config"
import { MongoClient } from "mongodb"

import { env } from "../config/env.js"

async function main() {
  if (!env.mongoUri) {
    throw new Error("MONGODB_URI is not defined")
  }

  const client = new MongoClient(env.mongoUri)
  try {
    await client.connect()
    const db = client.db(env.dbName)
    const now = new Date()

    const slots = await db.collection("doctorSlots").updateMany(
      { mode: { $ne: "Online" } },
      { $set: { mode: "Online", updatedAt: now } }
    )
    const bookings = await db.collection("bookings").updateMany(
      { mode: { $ne: "Online" } },
      { $set: { mode: "Online", updatedAt: now } }
    )

    console.log(`doctorSlots updated to Online: ${slots.modifiedCount}`)
    console.log(`bookings updated to Online: ${bookings.modifiedCount}`)

    const remaining = await db.collection("doctorSlots").countDocuments({
      mode: { $ne: "Online" },
    })
    console.log(`doctorSlots still non-Online: ${remaining}`)
  } finally {
    await client.close()
  }
}

main().catch((error) => {
  console.error("Failed to migrate slots to Online:", error)
  process.exit(1)
})
