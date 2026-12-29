// app/api/health/database/route.ts

import { NextResponse } from "next/server"
import mongoose from "mongoose"

import { dbConnect } from "@/lib/dbConnect"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    await dbConnect()

    const connectionState =
      mongoose.connection.readyState

    if (connectionState !== 1) {
      return NextResponse.json(
        {
          ok: false,
          database: "disconnected",
        },
        {
          status: 503,
        },
      )
    }

    return NextResponse.json({
      ok: true,
      database: "connected",
    })
  } catch (error) {
    console.error(
      "MongoDB connection failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        database: "unavailable",
      },
      {
        status: 503,
      },
    )
  }
}