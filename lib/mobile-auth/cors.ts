import {
  NextResponse,
} from "next/server"

export const mobileCorsHeaders = {
  "Access-Control-Allow-Origin":
    "*",

  "Access-Control-Allow-Methods":
    "GET, POST, PATCH, DELETE, OPTIONS",

  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, X-TicketTock-Team",
}

export function mobileOptionsResponse() {
  return new NextResponse(
    null,
    {
      status: 204,

      headers:
        mobileCorsHeaders,
    },
  )
}