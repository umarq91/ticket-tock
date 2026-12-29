import {
  NextResponse,
} from "next/server"

import {
  mobileAppLink,
} from "@/lib/mobile/appScheme"

export const dynamic =
  "force-dynamic"

export function GET() {
  const deepLink =
    mobileAppLink(
      "payouts?connect=refresh",
    )

  const encodedDeepLink =
    JSON.stringify(
      deepLink,
    )

  return new NextResponse(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Continue payout setup</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      box-sizing: border-box;
      background: #08090b;
      color: #ffffff;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    main {
      width: 100%;
      max-width: 420px;
      text-align: center;
    }

    h1 {
      margin: 0;
      font-size: 28px;
    }

    p {
      margin: 14px 0 24px;
      color: rgba(255,255,255,0.55);
      line-height: 1.6;
    }

    a {
      display: inline-flex;
      min-height: 48px;
      align-items: center;
      justify-content: center;
      padding: 0 24px;
      border-radius: 999px;
      background: #c7ff1a;
      color: #08090b;
      font-weight: 700;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main>
    <h1>Continue payout setup</h1>

    <p>
      Return to Ticket-Tock to generate a fresh, secure Stripe onboarding link.
    </p>

    <a href="${deepLink}">
      Return to Ticket-Tock
    </a>
  </main>

  <script>
    window.location.replace(${encodedDeepLink});
  </script>
</body>
</html>`,
    {
      status:
        200,

      headers: {
        "Content-Type":
          "text/html; charset=utf-8",

        "Cache-Control":
          "no-store",
      },
    },
  )
}