// lib/emailBrand.ts
//
// The TicketTock header at the top of every email: the round clock logo
// next to the TicketTock wordmark. The logo travels inside the email as an
// inline attachment (cid:), so it shows without the reader having to allow
// outside images. Every send that uses a header must pass
// EMAIL_LOGO_ATTACHMENTS.

import {
  EMAIL_IMAGES,
  type EmailImageName,
} from "@/lib/emailImageData"
import {
  EMAIL_LOGO_PNG_BASE64,
} from "@/lib/emailLogoData"

const LOGO_CONTENT_ID =
  "tickettock-logo"

const LOGO_URL =
  `cid:${LOGO_CONTENT_ID}`

export const EMAIL_LOGO_ATTACHMENTS = [
  {
    filename:
      "tickettock-logo.png",
    content:
      Buffer.from(
        EMAIL_LOGO_PNG_BASE64,
        "base64",
      ),
    contentType:
      "image/png",
    contentId:
      LOGO_CONTENT_ID,
  },
]

export const EMAIL_BRAND_HEADER = `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-collapse:collapse;">
    <tr>
      <td style="vertical-align:middle;padding:0 12px 0 0;">
        <img src="${LOGO_URL}" width="44" height="44" alt="Ticket-Tock" style="display:block;width:44px;height:44px;border:0;border-radius:50%;" />
      </td>
      <td style="vertical-align:middle;font-family:Arial,sans-serif;font-size:22px;font-weight:700;color:#ffffff;">
        Ticket-<span style="color:#c7ff1a;">Tock</span>
      </td>
    </tr>
  </table>
`

// The same header for light emails (white background).
export const EMAIL_BRAND_HEADER_LIGHT = `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-collapse:collapse;">
    <tr>
      <td style="vertical-align:middle;padding:0 12px 0 0;">
        <img src="${LOGO_URL}" width="44" height="44" alt="Ticket-Tock" style="display:block;width:44px;height:44px;border:0;border-radius:50%;" />
      </td>
      <td style="vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#111111;">
        Ticket-<span style="background:#111111;color:#c7ff1a;padding:1px 6px;border-radius:6px;margin-left:2px;">Tock</span>
      </td>
    </tr>
  </table>
`

// Gmail on iPhone in dark mode re-colours emails: our dark card turned light
// grey and the lime button dark green. It leaves background images alone, so
// keepBackground() paints a colour both ways. keepText() wraps text in two
// blend layers that undo Gmail's change to the text; the rule only matches
// inside Gmail (it puts <u></u> before the body), so other apps are unchanged.
// Use darkEmailDocument() so the rule is in the email's <head>.

export function keepBackground(
  color: string,
) {
  return `background-color:${color};background-image:linear-gradient(${color},${color});`
}

export function keepText(
  html: string,
) {
  return `<div class="tt-keep"><div class="tt-keep-inner">${html}</div></div>`
}

export function darkEmailDocument(
  body: string,
) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="color-scheme" content="dark" />
    <meta name="supported-color-schemes" content="dark" />
    <style>
      u + .body .tt-keep { background:#000000; mix-blend-mode:screen; }
      u + .body .tt-keep-inner { background:#000000; mix-blend-mode:difference; }
    </style>
  </head>
  <body class="body" style="margin:0;padding:0;${keepBackground("#08090b")}">
    ${body}
    ${uniqueMarker()}
  </body>
</html>`
}

// An image sent inside the email (cid:), like the logo. Gmail never
// re-colours images, so coloured text that must stay on brand is an image.
export function emailImageAttachment(
  name: EmailImageName,
) {
  return {
    filename:
      `tickettock-${name}.png`,
    content:
      Buffer.from(
        EMAIL_IMAGES[name].base64,
        "base64",
      ),
    contentType:
      "image/png",
    contentId:
      `tickettock-${name}`,
  }
}

export function emailImageTag(
  name: EmailImageName,
  alt: string,
) {
  const {
    width,
    height,
  } = EMAIL_IMAGES[name]

  return `<img src="cid:tickettock-${name}" width="${width}" height="${height}" alt="${alt}" style="display:block;width:${width}px;height:${height}px;border:0;" />`
}

// Gmail folds the part of an email that matches an earlier one in the same
// thread behind "•••". A resent invite would hide its button that way. An
// invisible, unique mark at the end makes every email differ.
export function uniqueMarker() {
  const mark =
    `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

  return `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:transparent;">${mark}</div>`
}

// EMAIL_BRAND_HEADER with the wordmark as an image, so "Tock" stays lime in
// Gmail's dark mode. Needs emailImageAttachment("wordmark") as well as
// EMAIL_LOGO_ATTACHMENTS.
export const EMAIL_BRAND_HEADER_KEPT = `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-collapse:collapse;">
    <tr>
      <td style="vertical-align:middle;padding:0 12px 0 0;">
        <img src="${LOGO_URL}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border:0;border-radius:50%;" />
      </td>
      <td style="vertical-align:middle;">
        ${emailImageTag("wordmark", "Ticket-Tock")}
      </td>
    </tr>
  </table>
`
