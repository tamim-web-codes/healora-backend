import { MongoClient } from "mongodb"

import { env } from "./env.js"

if (!env.mongoUri) {
  throw new Error("MONGODB_URI is not defined")
}

const client = new MongoClient(env.mongoUri)

export async function connectDatabase() {
  await client.connect()
  const database = client.db(env.dbName)

  await database.collection("bookings").createIndex(
    { slotId: 1 },
    { unique: true, name: "unique_booking_slot" }
  )
  await database.collection("stripeEvents").createIndex(
    { eventId: 1 },
    { unique: true, name: "unique_stripe_event" }
  )

  await database.collection("savedSpecialists").createIndex(
    { patientId: 1, doctorId: 1 },
    { unique: true, name: "unique_saved_specialist" }
  )
  await database.collection("ratings").createIndex(
    { patientId: 1, doctorId: 1 },
    { unique: true, name: "unique_patient_rating" }
  )

  return database
}

export const db = client.db(env.dbName)
