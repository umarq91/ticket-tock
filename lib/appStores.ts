// lib/appStores.ts

// Where to download the TicketTock app. Used by the home page badges, the
// "Get app" button in the phone top bar and the iPhone Safari app banner.
export const APP_STORE_ID = "6810683579"

export const APP_STORE_URL =
  `https://apps.apple.com/gb/app/tickettock/id${APP_STORE_ID}`

export const GOOGLE_PLAY_URL =
  "https://play.google.com/store/apps/details?id=app.tickettock.mobile"

export type AppPlatform = "android" | "ios" | "other"

// Most visitors arrive on a phone, so we lead with the store that matches it.
export function detectAppPlatform(
  userAgent: string | null | undefined,
): AppPlatform {
  if (!userAgent) {
    return "other"
  }

  if (/android/i.test(userAgent)) {
    return "android"
  }

  if (/iphone|ipad|ipod/i.test(userAgent)) {
    return "ios"
  }

  return "other"
}
