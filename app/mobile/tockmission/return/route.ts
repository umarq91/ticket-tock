// app/mobile/tockmission/return/route.ts — Stripe sends app users here after
// TockMission payout onboarding; this page opens the app again.

import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

const DEEP_LINK = "tickettock://tockmission?connect=returned"

export function GET() {
  const link = JSON.stringify(DEEP_LINK)

  return new NextResponse(
    `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Ticket-Tock</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07090b;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px}
    a{display:inline-block;margin-top:16px;padding:14px 22px;border-radius:999px;background:#c7ff1a;color:#000;font-weight:700;text-decoration:none}
  </style>
</head>
<body>
  <main>
    <h1>TockMission</h1>
    <p>Volviendo a Ticket-Tock… / Returning to Ticket-Tock…</p>
    <a href=${link}>Abrir Ticket-Tock / Open Ticket-Tock</a>
  </main>
  <script>window.location.replace(${link})</script>
</body>
</html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  )
}
