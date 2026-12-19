import "dotenv/config"

type Doctor = {
  userId: string
  name: string
  email: string
  consultationFee: number
}

type Slot = {
  id: string
  date: string
  startTime: string
  endTime: string
  fee: number
  mode: "In-Person" | "Online"
  status: "available"
}

const apiUrl = process.env.API_URL || "http://localhost:5000"

async function main() {
  const doctorsResponse = await fetch(`${apiUrl}/api/doctors`)
  if (!doctorsResponse.ok) {
    throw new Error(`Unable to fetch doctors: ${doctorsResponse.status}`)
  }

  const doctorsResult = (await doctorsResponse.json()) as {
    ok?: boolean
    data?: Doctor[]
  }
  if (!doctorsResult.ok || !Array.isArray(doctorsResult.data)) {
    throw new Error("Doctors API returned an invalid response.")
  }

  let totalSlots = 0
  const distribution: string[] = []

  for (const doctor of doctorsResult.data) {
    const slotsResponse = await fetch(
      `${apiUrl}/api/doctor-slots?doctorId=${encodeURIComponent(doctor.userId)}`
    )
    if (!slotsResponse.ok) {
      throw new Error(
        `Unable to fetch slots for ${doctor.name}: ${slotsResponse.status}`
      )
    }

    const slotsResult = (await slotsResponse.json()) as {
      ok?: boolean
      data?: Slot[]
    }
    if (!slotsResult.ok || !Array.isArray(slotsResult.data)) {
      throw new Error(`Slots API returned an invalid response for ${doctor.name}.`)
    }

    const slots = slotsResult.data
    totalSlots += slots.length
    distribution.push(`${doctor.name}=${slots.length}`)
  }

  console.log(
    `Fetched ${totalSlots} slots across ${doctorsResult.data.length} doctors from ${apiUrl}.`
  )
  console.log(`Slot distribution: ${distribution.join(", ")}`)
}

main().catch((error) => {
  console.error("Failed to seed demo doctor slots:", error)
  process.exit(1)
})
