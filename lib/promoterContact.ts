// Where promoters can reach the team: a WhatsApp link (https://wa.me/...),
// another https page, or a mailto: address, set in
// NEXT_PUBLIC_PROMOTER_CONTACT_URL. Anything else is ignored so a typo
// can't put a broken or unsafe link on the page.
export function getPromoterContactUrl(
  value: string | undefined = process.env.NEXT_PUBLIC_PROMOTER_CONTACT_URL,
) {
  if (!value?.trim()) {
    return null
  }

  const url = value.trim()

  if (url.startsWith("mailto:")) {
    return url
  }

  try {
    const parsed = new URL(url)

    return parsed.protocol === "https:"
      ? parsed.toString()
      : null
  } catch {
    return null
  }
}

export function isWhatsAppUrl(url: string) {
  try {
    const { hostname } = new URL(url)

    return (
      hostname === "wa.me" ||
      hostname === "api.whatsapp.com" ||
      hostname === "whatsapp.com" ||
      hostname.endsWith(".whatsapp.com")
    )
  } catch {
    return false
  }
}
