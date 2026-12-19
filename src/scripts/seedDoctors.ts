import "dotenv/config"

const apiUrl = process.env.API_URL || "http://localhost:5000"

type Doctor = {
  userId: string
  name: string
  email: string
  image?: string
  department: string
  specialtyTitle?: string
  isVerified?: boolean
  isSuspended?: boolean
}

async function main() {
  const response = await fetch(`${apiUrl}/api/doctors`)

  if (!response.ok) {
    throw new Error(`Unable to fetch doctors: ${response.status}`)
  }

  const result = (await response.json()) as { ok?: boolean; data?: Doctor[] }
  if (!result.ok || !Array.isArray(result.data)) {
    throw new Error("Doctors API returned an invalid response.")
  }

  const demoDoctors = result.data.filter((doctor) =>
    doctor.email?.toLowerCase().endsWith("@healora.demo")
  )

  console.log(`Fetched ${result.data.length} doctors from ${apiUrl}/api/doctors`)
  console.log(`Demo doctors found: ${demoDoctors.length}`)
  console.log(result.data.map((doctor) => doctor.name).join("\n"))
}

main().catch((error) => {
  console.error("Failed to fetch doctors:", error)
  process.exit(1)
})
