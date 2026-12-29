// lib/mobile/appScheme.ts
//
// The link scheme that hands people back to the TicketTock app (after paying,
// or after Stripe payout setup). The internal test app talks to the test site
// and answers to tickettock-test:// (app repo, app.config.ts), so it never
// competes with the App Store app for tickettock:// links.

import {
  isStagingDeployment,
} from "@/lib/deployment/environment"

export function getMobileAppScheme() {
  return isStagingDeployment()
    ? "tickettock-test"
    : "tickettock"
}

export function mobileAppLink(
  path: string,
) {
  return `${getMobileAppScheme()}://${path}`
}
