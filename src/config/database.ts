import { MongoClient } from "mongodb"

import { env } from "./env.js"

if (!env.mongoUri) {
  throw new Error("MONGODB_URI is not defined")
}

const client = new MongoClient(env.mongoUri)

export async function connectDatabase() {
  await client.connect()
  return client.db(env.dbName)
}

export const db = client.db(env.dbName)
