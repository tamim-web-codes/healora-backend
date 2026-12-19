import { app } from "./app.js"
import { connectDatabase } from "./config/database.js"
import { env } from "./config/env.js"

async function start() {
  await connectDatabase()
  console.log("MongoDB connected")

  app.listen(env.port, () => {
    console.log(`API running on http://localhost:${env.port}`)
  })
}

start().catch((error) => {
  console.error("Failed to start API", error)
  process.exit(1)
})
