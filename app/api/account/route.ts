// app/api/account/route.ts

import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"

export const runtime = "nodejs"
export const dynamic =
  "force-dynamic"

export async function GET() {
  const session =
    await auth()

  if (!session?.user) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Authentication required",
      },
      {
        status: 401,
      },
    )
  }

  return NextResponse.json({
    success: true,
    user: {
      id: session.user.id,
      name:
        session.user.name,
      email:
        session.user.email,
      role:
        session.user.role,
      accountStatus:
        session.user
          .accountStatus,
      promoterStatus:
        session.user
          .promoterStatus,
    },
  })
}