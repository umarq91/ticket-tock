import type {
  Metadata,
} from "next"
import {
  notFound,
} from "next/navigation"

import {
  CheckoutMobileReturn,
} from "@/components/checkout/CheckoutMobileReturn"
import {
  Page,
} from "@/components/ui/Page"
import {
  mobileAppLink,
} from "@/lib/mobile/appScheme"
import {
  CheckoutSuccessStatus,
} from "@/components/checkout/CheckoutSuccessStatus"

export const metadata: Metadata = {
  title:
    "Checkout complete",

  robots: {
    index: false,
    follow: false,
  },
}

interface CheckoutSuccessPageProps {
  searchParams: Promise<{
    session_id?: string
    // Paid in full with TockCredit: no Stripe session.
    order_id?: string
    source?: string
  }>
}

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const {
    session_id,
    order_id,
    source,
  } = await searchParams

  const validSession =
    !!session_id &&
    session_id.startsWith(
      "cs_",
    )

  const validOrder =
    !!order_id &&
    /^[a-f0-9]{24}$/i.test(
      order_id,
    )

  if (!validSession && !validOrder) {
    notFound()
  }

  return (
    <Page width="narrow" className="sm:pt-12">
      {/* Bought in the app: this browser isn't signed in, so instead of
          checking the order here, hand the buyer back to the app, which
          shows the tickets. */}
      {source === "mobile" ? (
        <CheckoutMobileReturn
          appReturnUrl={
            mobileAppLink(
              "checkout/success",
            )
          }
        />
      ) : (
        <CheckoutSuccessStatus
          sessionId={
            validSession
              ? session_id ?? null
              : null
          }
          orderId={
            validSession
              ? null
              : order_id ?? null
          }
        />
      )}
    </Page>
  )
}