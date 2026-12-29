// lib/promoterLeads.ts

// Emails for "Prefer to talk first?" on /para-productores: one to the
// TicketTock team with the promoter's details, one automatic reply to the
// promoter. Recipients: PROMOTER_LEAD_EMAILS (comma-separated), otherwise
// chad@tickettock.app. Staging only emails allowlisted addresses.

import { currentLocale } from "@/i18n/config"
import "server-only"

import {
  EMAIL_BRAND_HEADER_KEPT,
  EMAIL_LOGO_ATTACHMENTS,
  darkEmailDocument,
  emailImageAttachment,
  emailImageTag,
  keepBackground,
  keepText,
} from "@/lib/emailBrand"
import {
  EMAIL_IMAGES,
  type EmailImageName,
} from "@/lib/emailImageData"

import { createResendClient } from "@/lib/resendClient"

import {
  isEmailDeliveryAllowed,
  maskEmailAddress,
  withStagingLabel,
} from "@/lib/deployment/environment"
import type {
  IPromoterLead,
} from "@/models/PromoterLead"

const DEFAULT_LEAD_RECIPIENTS = [
  "chad@tickettock.app",
]

const VOLUME_LABELS: Record<string, string> = {
  first: "Planning their first event",
  "1-2": "1–2 events a month",
  "3-5": "3–5 events a month",
  "6+": "6+ events a month",
}

const AUTO_REPLY = {
  en: {
    subject: "Thanks for getting in touch with Ticket-Tock",
    greeting: "Thanks, {name}!",
    title: "We'll be in touch within one business day.",
    body: "We've got your details. While you wait, here's how Ticket-Tock helps you sell every ticket.",
    offer: "0% commission for 90 days",
    pointsTitle: "Why promoters choose Ticket-Tock",
    points: [
      "Prices drop automatically as your event gets closer, never below the minimum you set.",
      "Sales and audience data included, so you know who's buying.",
      "You control your tickets from your promoter dashboard.",
    ],
    action: "Create your promoter account",
    reply: "Questions? Just reply to this email and our team will answer.",
    note: "0% promoter commission for the first 90 days after your account is approved. Buyers pay an 11% service fee.",
  },
  "es-MX": {
    subject: "Gracias por escribir a Ticket-Tock",
    greeting: "¡Gracias, {name}!",
    title: "Te contactaremos dentro de un día hábil.",
    body: "Recibimos tus datos. Mientras tanto, así es como Ticket-Tock te ayuda a vender cada entrada.",
    offer: "0% de comisión por 90 días",
    pointsTitle: "Por qué los productores eligen Ticket-Tock",
    points: [
      "Los precios bajan solos a medida que se acerca tu evento, nunca bajo el mínimo que tú defines.",
      "Datos de ventas y de tu público incluidos, para que sepas quién compra.",
      "Controlas tus entradas desde tu panel de productor.",
    ],
    action: "Crea tu cuenta de productor",
    reply: "¿Preguntas? Responde a este correo y nuestro equipo te contestará.",
    note: "0% de comisión para productores durante los primeros 90 días después de aprobar tu cuenta. Los compradores pagan un cargo por servicio de 11%.",
  },
  "pt-BR": {
    subject: "Obrigado por entrar em contato com a Ticket-Tock",
    greeting: "Obrigado, {name}!",
    title: "Entraremos em contato em até um dia útil.",
    body: "Recebemos seus dados. Enquanto isso, veja como a Ticket-Tock ajuda você a vender todos os ingressos.",
    offer: "0% de comissão por 90 dias",
    pointsTitle: "Por que os produtores escolhem a Ticket-Tock",
    points: [
      "Os preços caem automaticamente conforme o evento se aproxima, nunca abaixo do mínimo que você define.",
      "Dados de vendas e do público incluídos, para você saber quem está comprando.",
      "Você controla seus ingressos pelo painel do produtor.",
    ],
    action: "Crie sua conta de produtor",
    reply: "Dúvidas? É só responder a este e-mail que nossa equipe responde.",
    note: "0% de comissão para produtores nos primeiros 90 dias após a aprovação da sua conta. Os compradores pagam uma taxa de serviço de 11%.",
  },
} as const

// Pictures in the reader's language (Gmail's dark mode re-colours text and
// buttons, never pictures): lib/emailImageData.ts.
const IMAGE_LOCALE = {
  en: "en",
  "es-MX": "es",
  "pt-BR": "pt",
} as const

// Like emailImageTag, but shrinks to fit a phone screen (buttons, Tock).
function fluidImageTag(
  name: EmailImageName,
  alt: string,
  width: number = EMAIL_IMAGES[name].width,
) {
  return `<img src="cid:tickettock-${name}" width="${width}" alt="${alt}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;" />`
}

const STEP_IMAGES = [
  "step-1",
  "step-2",
  "step-3",
] as const

function escapeHtml(
  value: string,
) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function emailClient() {
  const apiKey =
    process.env.RESEND_API_KEY

  const from =
    process.env.EMAIL_FROM

  if (!apiKey || !from) {
    throw new Error(
      "RESEND_API_KEY or EMAIL_FROM is not configured",
    )
  }

  return {
    resend:
      createResendClient(apiKey),
    from,
  }
}

function configuredLeadRecipients() {
  const configured =
    process.env.PROMOTER_LEAD_EMAILS
      ?.split(",")
      .map(value => value.trim())
      .filter(value => /^[^\s@]+@[^\s@]+$/.test(value)) ?? []

  return configured.length > 0
    ? configured
    : DEFAULT_LEAD_RECIPIENTS
}

function leadRecipients() {
  return configuredLeadRecipients().filter(email => {
    const allowed =
      isEmailDeliveryAllowed(email)

    if (!allowed) {
      console.warn(
        "Staging: skipped promoter lead email to",
        maskEmailAddress(email),
      )
    }

    return allowed
  })
}

function applicationUrl() {
  return (
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "https://tickettock.app"
  ).replace(/\/+$/, "")
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  "es-MX": "Spanish",
  "pt-BR": "Portuguese",
}

// The TicketTock card both lead emails sit in: lime, blue and pink stripe on
// top, the logo and wordmark, dark card (kept dark in Gmail's dark mode).
function brandedCard(
  inner: string,
) {
  const stripe = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      <tr>
        <td height="6" style="height:6px;line-height:6px;font-size:0;${keepBackground("#c7ff1a")}">&nbsp;</td>
        <td height="6" style="height:6px;line-height:6px;font-size:0;${keepBackground("#45dfff")}">&nbsp;</td>
        <td height="6" style="height:6px;line-height:6px;font-size:0;${keepBackground("#ff65d8")}">&nbsp;</td>
      </tr>
    </table>
  `

  return darkEmailDocument(`
    <div style="${keepBackground("#08090b")}padding:32px 14px;font-family:Arial,Helvetica,sans-serif;color:#ffffff;">
      <div style="max-width:600px;margin:0 auto;${keepBackground("#2b3036")}border-radius:21px;padding:1px;">
        <div style="${keepBackground("#111316")}border-radius:20px;overflow:hidden;">
          ${stripe}
          <div style="padding:28px 28px 30px;">
            ${EMAIL_BRAND_HEADER_KEPT}
            ${inner}
          </div>
        </div>
      </div>
    </div>
  `)
}

export async function notifyTeamOfPromoterLead(
  lead: IPromoterLead,
) {
  const to =
    leadRecipients()

  if (to.length === 0) {
    return false
  }

  const {
    resend,
    from,
  } = emailClient()

  const volume =
    VOLUME_LABELS[lead.eventsPerMonth] ??
    lead.eventsPerMonth

  // The message sits in its own box above these rows.
  const rows: [string, string][] = [
    ["Name", lead.name],
    ["Promoter / company", lead.company],
    ["Email", lead.email],
    ["Phone", lead.phone ?? "—"],
    ["Events", volume],
    ["Language", LANGUAGE_LABELS[currentLocale(lead.locale)] ?? lead.locale],
    ...Object.entries(lead.utm).map(
      ([key, value]) => [key, value] as [string, string],
    ),
  ]

  const {
    error,
  } = await resend.emails.send({
    attachments: [
      ...EMAIL_LOGO_ATTACHMENTS,
      emailImageAttachment("wordmark"),
      emailImageAttachment("lead-reply-en"),
    ],
    from,
    to,
    replyTo:
      lead.email,
    subject:
      withStagingLabel(
        `New promoter lead: ${lead.company} (${volume})`,
      ),
    html: brandedCard(`
      <div style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9aa0a6;">
        ${keepText("New promoter lead")}
      </div>
      <h1 style="margin:0 0 6px;font-size:28px;line-height:1.2;color:#ffffff;">
        ${keepText(escapeHtml(lead.company))}
      </h1>
      <div style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#d0d0d0;">
        ${keepText(`${escapeHtml(lead.name)} · ${escapeHtml(volume)} · from the promoter page`)}
      </div>
      ${lead.message ? `
        <div style="${keepBackground("#1b1f24")}border-radius:14px;padding:16px 18px;margin:0 0 22px;">
          <div style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9aa0a6;">${keepText("Their message")}</div>
          <div style="margin:0;font-size:17px;line-height:1.5;color:#ffffff;">${keepText(escapeHtml(lead.message))}</div>
        </div>
      ` : ""}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;font-size:15px;">
        ${rows.map(([label, value]) => `
          <tr>
            <td style="padding:11px 14px 11px 0;border-top:1px solid #2b3036;color:#9aa0a6;vertical-align:top;white-space:nowrap;">${keepText(escapeHtml(label))}</td>
            <td style="padding:11px 0;border-top:1px solid #2b3036;color:#ffffff;font-weight:700;vertical-align:top;word-break:break-word;">${label === "Email"
              // Our own link in brand blue: mail apps otherwise turn the
              // address into a dark blue link that's hard to read here.
              ? `<a href="mailto:${escapeHtml(value)}" style="color:#45dfff;text-decoration:underline;">${escapeHtml(value)}</a>`
              : keepText(escapeHtml(value))}</td>
          </tr>
        `).join("")}
      </table>
      <a href="mailto:${escapeHtml(lead.email)}?subject=${encodeURIComponent("Ticket-Tock")}" style="display:inline-block;margin:26px 0 12px;text-decoration:none;">
        ${fluidImageTag("lead-reply-en", "Reply to this lead")}
      </a>
      <div style="margin:0;font-size:13px;line-height:1.5;color:#9aa0a6;">
        ${keepText("Or just hit Reply: it goes straight to them.")}
      </div>
    `),
  })

  if (error) {
    throw new Error(error.message)
  }

  return true
}

export async function sendPromoterLeadAutoReply(
  lead: IPromoterLead,
) {
  if (!isEmailDeliveryAllowed(lead.email)) {
    console.warn(
      "Staging: skipped promoter lead auto-reply to",
      maskEmailAddress(lead.email),
    )
    return
  }

  const copy =
    lead.locale in AUTO_REPLY
      ? AUTO_REPLY[lead.locale as keyof typeof AUTO_REPLY]
      : AUTO_REPLY["es-MX"]

  const {
    resend,
    from,
  } = emailClient()

  const signupUrl =
    `${applicationUrl()}/signup?role=promoter`

  const appUrl =
    applicationUrl()

  const firstName =
    lead.name.trim().split(/\s+/)[0] ?? ""

  const imageLocale =
    IMAGE_LOCALE[
      (lead.locale in IMAGE_LOCALE
        ? lead.locale
        : "es-MX") as keyof typeof IMAGE_LOCALE
    ]

  const points =
    copy.points.map((point, index) => `
      <tr>
        <td width="44" valign="top" style="padding:0 0 16px;">
          ${emailImageTag(STEP_IMAGES[index], String(index + 1))}
        </td>
        <td valign="top" style="padding:5px 0 16px;font-size:16px;line-height:1.5;color:#d0d0d0;">${keepText(escapeHtml(point))}</td>
      </tr>
    `).join("")

  const {
    error,
  } = await resend.emails.send({
    attachments: [
      ...EMAIL_LOGO_ATTACHMENTS,
      emailImageAttachment("wordmark"),
      emailImageAttachment("tock"),
      emailImageAttachment(`lead-offer-${imageLocale}`),
      emailImageAttachment(`lead-signup-${imageLocale}`),
      ...STEP_IMAGES.map((name) =>
        emailImageAttachment(name),
      ),
    ],
    from,
    to: lead.email,
    replyTo:
      configuredLeadRecipients(),
    subject:
      withStagingLabel(copy.subject),
    html: brandedCard(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        <tr>
          <td valign="middle" style="padding:0 12px 0 0;">
            <h1 style="margin:0 0 10px;font-size:28px;line-height:1.15;color:#ffffff;">
              ${keepText(escapeHtml(copy.greeting.replace("{name}", firstName)))}
            </h1>
            <div style="margin:0;font-size:18px;line-height:1.35;font-weight:700;color:#ffffff;">
              ${keepText(escapeHtml(copy.title))}
            </div>
          </td>
          <td width="96" valign="bottom" style="width:96px;">
            ${fluidImageTag("tock", "", 96)}
          </td>
        </tr>
      </table>
      <div style="margin:18px 0 20px;font-size:16px;line-height:1.6;color:#d0d0d0;">
        ${keepText(escapeHtml(copy.body))}
      </div>
      <div style="margin:0 0 26px;">
        ${fluidImageTag(`lead-offer-${imageLocale}`, escapeHtml(copy.offer))}
      </div>
      <div style="margin:0 0 16px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#9aa0a6;">
        ${keepText(escapeHtml(copy.pointsTitle))}
      </div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${points}</table>
      <a href="${escapeHtml(signupUrl)}" style="display:block;margin:12px 0 18px;text-decoration:none;">
        ${fluidImageTag(`lead-signup-${imageLocale}`, escapeHtml(copy.action))}
      </a>
      <div style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#d0d0d0;">
        ${keepText(escapeHtml(copy.reply))}
      </div>
      <div style="border-top:1px solid #2b3036;padding-top:16px;">
        <div style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#8a8f96;">${keepText(escapeHtml(copy.note))}</div>
        <div style="margin:0;font-size:12px;"><a href="${escapeHtml(appUrl)}" style="color:#c7ff1a;">tickettock.app</a></div>
      </div>
    `),
  })

  if (error) {
    throw new Error(error.message)
  }
}
