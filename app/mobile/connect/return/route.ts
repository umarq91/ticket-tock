import {
  NextResponse,
} from "next/server"

import {
  mobileAppLink,
} from "@/lib/mobile/appScheme"

export const dynamic =
  "force-dynamic"

export function GET() {
  return new NextResponse(
    createRedirectPage({
      deepLink:
        mobileAppLink(
          "payouts?connect=returned",
        ),

      title:
        "Returning to Ticket-Tock",

      description:
        "Your payout setup has been returned to Ticket-Tock.",

      button:
        "Return to Ticket-Tock",
    }),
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

function createRedirectPage({
  deepLink,
  title,
  description,
  button,
}: {
  deepLink: string
  title: string
  description: string
  button: string
}) {
  const encodedDeepLink =
    JSON.stringify(
      deepLink,
    )

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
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
    <h1>${title}</h1>
    <p>${description}</p>
    <a href="${deepLink}">${button}</a>
  </main>

  <script>
    window.location.replace(${encodedDeepLink});
  </script>
</body>
</html>`
}