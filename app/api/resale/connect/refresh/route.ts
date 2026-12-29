// Back from Stripe's payout set-up. The sell page refreshes the account state.

export const dynamic = "force-dynamic"

export function GET() {
  return new Response(null, { status: 303, headers: { Location: "/resale/sell?connect=refresh" } })
}
