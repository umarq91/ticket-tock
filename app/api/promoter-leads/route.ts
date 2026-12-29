// api/promoter-leads

// POST: "Prefer to talk first?" on /para-productores. Saves the lead, emails
// the TicketTock team and sends the promoter an automatic reply. Limited to
// 5 per hour per IP; a hidden "website" field catches bots.

import { localeSchema } from "@/lib/validation/locale"
import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  getClientIp,
} from "@/lib/getClientIp"
import {
  notifyTeamOfPromoterLead,
  sendPromoterLeadAutoReply,
} from "@/lib/promoterLeads"
import {
  createRateLimitIdentifier,
  rateLimits,
} from "@/lib/rateLimit"
import PromoterLead, {
  PROMOTER_LEAD_EVENT_VOLUMES,
} from "@/models/PromoterLead"

const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]

const leadSchema =
  z.object({
    name:
      z.string()
        .trim()
        .min(2)
        .max(100),
    company:
      z.string()
        .trim()
        .min(2)
        .max(120),
    email:
      z.string()
        .trim()
        .email()
        .max(200),
    phone:
      z.string()
        .trim()
        .max(40)
        .optional(),
    eventsPerMonth:
      z.enum(
        PROMOTER_LEAD_EVENT_VOLUMES,
      ),
    message:
      z.string()
        .trim()
        .max(1000)
        .optional(),
    locale:
      localeSchema
        .default("es-MX"),
    utm:
      z.record(
        z.string(),
        z.string().max(200),
      )
        .optional(),
    // Honeypot: hidden from people, filled in by bots.
    website:
      z.string()
        .optional(),
  })

function failure(
  error: string,
  status: number,
) {
  return NextResponse.json(
    {
      ok: false,
      error,
    },
    {
      status,
    },
  )
}

export async function POST(
  request: Request,
) {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    return failure(
      "invalid_json",
      400,
    )
  }

  const parsed =
    leadSchema.safeParse(body)

  if (!parsed.success) {
    return failure(
      "validation_failed",
      422,
    )
  }

  const input =
    parsed.data

  // Pretend success to bots so they don't retry.
  if (input.website) {
    return NextResponse.json({
      ok: true,
    })
  }

  const limit =
    await rateLimits.promoterLead.limit(
      createRateLimitIdentifier(
        "promoter-lead",
        getClientIp(request),
      ),
    )

  if (!limit.success) {
    return failure(
      "too_many_requests",
      429,
    )
  }

  await dbConnect()

  const utm =
    Object.fromEntries(
      Object.entries(
        input.utm ?? {},
      ).filter(([key]) =>
        UTM_KEYS.includes(key),
      ),
    )

  const lead =
    await PromoterLead.create({
      name:
        input.name,
      company:
        input.company,
      email:
        input.email,
      phone:
        input.phone || null,
      eventsPerMonth:
        input.eventsPerMonth,
      message:
        input.message || null,
      locale:
        input.locale,
      utm,
    })

  // The lead is saved; email problems are logged, not shown to the promoter.
  try {
    if (await notifyTeamOfPromoterLead(lead)) {
      lead.notifiedAt =
        new Date()
      await lead.save()
    }
  } catch (error) {
    console.error(
      "Promoter lead team email failed",
      error,
    )
  }

  try {
    await sendPromoterLeadAutoReply(lead)
  } catch (error) {
    console.error(
      "Promoter lead auto-reply failed",
      error,
    )
  }

  return NextResponse.json({
    ok: true,
  })
}
