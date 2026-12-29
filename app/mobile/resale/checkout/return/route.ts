import { mobileAppLink } from "@/lib/mobile/appScheme"

export function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const orderId = query.get("orderId") ?? ""
  const result = query.get("result")
  if (!/^[a-f0-9]{24}$/i.test(orderId) || !["success", "cancelled"].includes(result ?? "")) {
    return new Response(null, { status: 400 })
  }
  const url = mobileAppLink(`checkout/${result}?orderId=${orderId}`)
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Ticket-Tock</title><body><p>Return to Ticket-Tock to check your payment.</p><a href="${url}">Return to Ticket-Tock</a><script>window.location.replace(${JSON.stringify(url)})</script></body></html>`, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" },
  })
}
