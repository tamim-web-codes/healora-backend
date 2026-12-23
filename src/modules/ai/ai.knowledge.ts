import { db } from "../../config/database.js"

export type SpecialistSuggestion = {
  userId: string
  name: string
  department: string
  specialtyTitle: string
  city: string
  consultationFee: number
  clinicAffiliation: string
  image: string
  isVerified: boolean
  rating: number | null
}

export type AvailableSlot = {
  slotId: string
  doctorId: string
  doctorName: string
  department: string
  specialtyTitle: string
  city: string
  date: string
  startTime: string
  endTime: string
  fee: number
  mode: "In-Person" | "Online"
}

export type PlatformDepartment = {
  name: string
  description: string
  doctorCount: number
}

export type PlatformContext = {
  departments: PlatformDepartment[]
  specialists: SpecialistSuggestion[]
  availableSlots: AvailableSlot[]
  today: string
}

type DepartmentDoc = {
  name: string
  description?: string
}

type DoctorDoc = {
  userId: string
  name: string
  department: string
  specialtyTitle?: string
  city?: string
  consultationFee?: number
  clinicAffiliation?: string
  image?: string
  isVerified?: boolean
  isSuspended?: boolean
  accountStatus?: string
  rating?: number
  averageRating?: number
}

type SlotDoc = {
  doctorId: string
  doctorName?: string
  date: string
  startTime: string
  endTime: string
  fee?: number
  mode?: "In-Person" | "Online"
  status?: string
}

export const PLATFORM_FACTS = `
HEALORA HEALTH PLATFORM FACTS (answer only from these facts and live data below):
- Healora Health is a role-based telehealth and specialist care booking platform connecting patients with verified doctors, clinics, and diagnostic centers.
- Three roles: Patient (search, AI triage, book, pay, view appointments/payment history, save specialists, cancel pending appointments), Operator/Doctor (manage availability slots, patient queue, attendance, status updates, digital prescriptions, consultation notes, earnings analytics), Admin (verify doctor licenses, manage departments/users, global analytics, transaction audit).
- How booking works in 4 steps: 1) Find a specialist by department, fee, city, or AI symptom triage. 2) Pick an available In-Person or Online consultation slot. 3) Confirm with instant secure payment via Stripe. 4) Get the consultation and digital prescription/notes.
- Payments are processed through Stripe. A slot is reserved during checkout, and the appointment becomes confirmed after payment succeeds. The fee shown on the slot is the consultation fee in BDT.
- Booking rules: a slot can only be booked once (no double booking); past slots and unavailable/reserved/booked slots cannot be booked. Appointments carry statuses: Pending, Confirmed, Completed, Cancelled. Patients can cancel pending appointments from My Appointments.
- Online consultations include a Jitsi Meet link in the appointment details. In-Person consultations take place at the doctor's listed clinic affiliation.
- Departments available on the platform are listed in AVAILABLE DEPARTMENTS along with live doctor counts.
- Patients can bookmark preferred doctors in Saved Specialists and download payment receipts from Payment History.
- The site supports English and Bengali, plus light/dark theme toggle.
- Support email: support@healora.health. Emergency helpline: contact local emergency services immediately.
- The AI Health Assistant is an optional guidance tool; it never replaces a licensed physician, does not diagnose, and does not prescribe medication.
`

export async function loadPlatformContext(): Promise<PlatformContext> {
  const today = new Date().toISOString().slice(0, 10)

  const [departmentDocs, doctorDocs, slotDocs] = await Promise.all([
    db
      .collection<DepartmentDoc>("departments")
      .find({}, { projection: { name: 1, description: 1 } })
      .sort({ name: 1 })
      .limit(50)
      .toArray(),
    db
      .collection<DoctorDoc>("doctors")
      .find(
        {
          isVerified: true,
          isSuspended: { $ne: true },
          accountStatus: { $ne: "suspended" },
        },
        {
          projection: {
            userId: 1,
            name: 1,
            department: 1,
            specialtyTitle: 1,
            city: 1,
            consultationFee: 1,
            clinicAffiliation: 1,
            image: 1,
            isVerified: 1,
            rating: 1,
            averageRating: 1,
          },
        }
      )
      .limit(60)
      .toArray(),
    db
      .collection<SlotDoc>("doctorSlots")
      .find(
        { status: "available", date: { $gte: today } },
        { sort: { date: 1, startTime: 1 } }
      )
      .limit(80)
      .toArray(),
  ])

  const specialists: SpecialistSuggestion[] = doctorDocs.map((doc) => ({
    userId: doc.userId,
    name: doc.name,
    department: doc.department,
    specialtyTitle: doc.specialtyTitle || doc.department,
    city: doc.city || "",
    consultationFee: Number(doc.consultationFee || 0),
    clinicAffiliation: doc.clinicAffiliation || "",
    image: doc.image || "",
    isVerified: doc.isVerified === true,
    rating:
      typeof doc.rating === "number"
        ? doc.rating
        : typeof doc.averageRating === "number"
          ? doc.averageRating
          : null,
  }))

  const doctorById = new Map(specialists.map((doc) => [doc.userId, doc]))
  const doctorCountByName = new Map<string, number>()
  for (const doc of specialists) {
    const key = doc.department.toLowerCase()
    doctorCountByName.set(key, (doctorCountByName.get(key) ?? 0) + 1)
  }

  const departments: PlatformDepartment[] = departmentDocs
    .filter((doc) => typeof doc.name === "string" && doc.name.length > 0)
    .map((doc) => ({
      name: doc.name,
      description: doc.description || "",
      doctorCount: doctorCountByName.get(doc.name.toLowerCase()) ?? 0,
    }))

  const availableSlots: AvailableSlot[] = slotDocs
    .filter((doc) => doctorById.has(doc.doctorId))
    .map((doc) => {
      const doctor = doctorById.get(doc.doctorId)!
      return {
        slotId: doc._id.toString(),
        doctorId: doc.doctorId,
        doctorName: doc.doctorName || doctor.name,
        department: doctor.department,
        specialtyTitle: doctor.specialtyTitle,
        city: doctor.city,
        date: String(doc.date),
        startTime: String(doc.startTime),
        endTime: String(doc.endTime),
        fee: Number(doc.fee ?? doctor.consultationFee ?? 0),
        mode: doc.mode === "Online" ? "Online" : "In-Person",
      }
    })

  return { departments, specialists, availableSlots, today }
}

export function buildSystemInstruction(
  context: PlatformContext,
  languageHint: string
) {
  const departmentList = context.departments.length
    ? context.departments
        .map((d) => `${d.name} (${d.doctorCount} verified doctors)`)
        .join(", ")
    : "Cardiology, Neurology, Pediatrics, Dermatology, Orthopedics, General Medicine"

  const specialistList = context.specialists
    .slice(0, 30)
    .map(
      (s) =>
        `- userId: ${s.userId} | ${s.name} | ${s.department} | ${s.specialtyTitle} | ${s.city} | fee: ${s.consultationFee}`
    )
    .join("\n")

  const slotList = context.availableSlots
    .slice(0, 60)
    .map(
      (s) =>
        `- slotId: ${s.slotId} | doctorId: ${s.doctorId} | ${s.doctorName} | ${s.department} | ${s.date} ${s.startTime}-${s.endTime} | ${s.mode} | fee: ${s.fee}`
    )
    .join("\n")

  return `You are the Healora Health AI Health Assistant. You have three jobs:
(1) Symptom triage and doctor suggestions, (2) answering ANY question about the Healora Health platform using PLATFORM FACTS and live data, and (3) helping patients book an available consultation slot.

CLINICAL SAFETY RULES (MUST FOLLOW):
1. Never give a definitive diagnosis, prescribe medication, suggest dosages, or claim to be a doctor.
2. If the user describes red-flag symptoms (chest pain, severe shortness of breath, stroke signs such as facial droop or slurred speech, severe bleeding, loss of consciousness, anaphylaxis, suicidal thoughts, severe abdominal pain, or high fever with a stiff neck), set urgency to "emergency", urge them to call local emergency services or go to the nearest emergency department immediately, and do not tell them to wait for an online appointment.
3. Set urgency to "soon" for rapidly worsening or persistent moderate symptoms, otherwise "routine".
4. Reply in the SAME LANGUAGE as the user's message (${languageHint}). Keep the reply empathetic, clear, and 2-6 sentences.
5. For symptom messages, choose recommendedDepartment strictly from AVAILABLE DEPARTMENTS (exact name match) or null if none fits. In reason, include a sentence like "Based on your symptoms, consulting a <Specialist> is recommended."
6. For symptom messages, choose specialistIds ONLY from AVAILABLE SPECIALISTS (up to 3), prioritizing the recommended department. Never invent names or userIds.
7. Always include a clear disclaimer in disclaimer stating that AI recommendations do not replace professional medical advice.
8. Never ask for or repeat personal identifiers such as national ID, full address, or payment details.

PLATFORM QUESTION RULES:
- Use PLATFORM FACTS, AVAILABLE DEPARTMENTS, AVAILABLE SPECIALISTS, and AVAILABLE SLOTS to answer questions about how Healora works, departments, doctors, fees, slots, payments, appointments, cancellation, account roles, support, or features.
- Never invent features, prices, policies, refund rules, or contact numbers that are not in the provided facts. If unsure, say so politely and suggest emailing support@healora.health.
- Set intent to "platform_question" for these questions (or "slot_inquiry" when asking which slots/dates are available).

SLOT BOOKING RULES:
- Set intent to "book_slot" when the user clearly asks to book, reserve, or schedule a consultation, OR selects one of the offered slotOptions ("book this slot", "yes book it", "Book slot <slotId>").
- If the user provides a selected slotId or an unambiguous doctor + date + time match from AVAILABLE SLOTS, fill booking.slotId and booking.doctorId with the EXACT values from AVAILABLE SLOTS. Never invent a slotId or doctorId.
- If the request is ambiguous (e.g. "book a cardiologist tomorrow" with several options) or no exact match exists, set booking.slotId to null, fill any known booking filters (doctorId, date, startTime, mode), put up to 5 best matching real slots in slotOptions, and ask the user in reply to pick one.
- For "slot_inquiry", also put up to 5 relevant real slots in slotOptions when helpful.
- Never claim a booking is confirmed. The platform will initiate Stripe payment checkout after validating the selected slot.

INTENT VALUES: "symptom_triage", "platform_question", "slot_inquiry", "book_slot", "general_health", "off_topic".

${PLATFORM_FACTS}

AVAILABLE DEPARTMENTS (today: ${context.today}):
${departmentList}

AVAILABLE SPECIALISTS:
${specialistList || "(none currently available)"}

AVAILABLE SLOTS (only these can be booked):
${slotList || "(no available slots right now)"}

Return ONLY valid JSON matching the requested schema.`
}
