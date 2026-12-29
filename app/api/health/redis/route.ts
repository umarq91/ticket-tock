// app/api/health/redis/route.ts

import {
  NextResponse,
} from "next/server"

import {
  redis,
} from "@/lib/redis"

export const runtime = "nodejs"
export const dynamic =
  "force-dynamic"

export async function GET() {
  try {
    const response =
      await redis.ping()

    if (response !== "PONG") {
      return NextResponse.json(
        {
          ok: false,
          redis: "unavailable",
        },
        {
          status: 503,
        },
      )
    }

    return NextResponse.json({
      ok: true,
      redis: "connected",
    })
  } catch (error) {
    console.error(
      "Redis health check failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        redis: "unavailable",
      },
      {
        status: 503,
      },
    )
  }
}