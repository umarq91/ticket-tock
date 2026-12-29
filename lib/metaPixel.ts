// lib/metaPixel.ts
//
// Meta (Facebook/Instagram) pixel. It tells Meta Ads which visitors came from
// an ad and what they did next, so ads can be optimized for promoter sign-ups
// instead of clicks. The pixel ID is public (it is visible in any page's code).
// Set NEXT_PUBLIC_META_PIXEL_ID to use another pixel, or to "off" to turn it off.

const DEFAULT_META_PIXEL_ID = "1674349517428318"

export function getMetaPixelId(
  value: string | undefined = process.env.NEXT_PUBLIC_META_PIXEL_ID,
): string | null {
  const id = (value ?? DEFAULT_META_PIXEL_ID).trim()

  if (!id || id.toLowerCase() === "off") {
    return null
  }

  return /^\d{10,20}$/.test(id) ? id : null
}

type Fbq = (
  command: "init" | "track" | "trackCustom",
  name: string,
  params?: Record<string, string | number>,
) => void

declare global {
  interface Window {
    fbq?: Fbq
  }
}

// Standard Meta events used on the site:
// - PageView: every page (sent by the MetaPixel component)
// - Lead: a tap on WhatsApp or on "become a producer"
// - CompleteRegistration: an account was created
export function trackMetaEvent(
  name: "Lead" | "CompleteRegistration",
  params?: Record<string, string | number>,
) {
  try {
    window.fbq?.("track", name, params)
  } catch {
    // Tracking must never break the page.
  }
}
