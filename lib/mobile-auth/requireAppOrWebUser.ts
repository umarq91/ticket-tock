// lib/mobile-auth/requireAppOrWebUser.ts
//
// For routes that serve the app AND the website (TockTrade tickets from other
// apps): the app's Bearer token first, else the website's sign-in session.
// Same shape as requireMobileUser. Only same-site requests carry the website
// session cookie (SameSite=Lax), so another site can't act for a signed-in
// person.

import "server-only"

import { auth } from "@/auth"
import { dbConnect } from "@/lib/dbConnect"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import User from "@/models/User"

export async function requireAppOrWebUser(request: Request) {
  if (request.headers.get("authorization")?.startsWith("Bearer ")) {
    return requireMobileUser(request)
  }

  const session = await auth()

  if (!session?.user?.id) {
    return null
  }

  await dbConnect()

  const user = await User.findById(session.user.id)
    .select("name email image role accountStatus promoterStatus sessionVersion emailVerified")
    .lean()

  if (!user || user.accountStatus !== "active" ||
      (user.sessionVersion ?? 0) !== session.user.sessionVersion) {
    return null
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    role: user.role,
    accountStatus: user.accountStatus,
    promoterStatus: user.promoterStatus,
    sessionVersion: user.sessionVersion ?? 0,
    emailVerified: user.emailVerified ? new Date(user.emailVerified).toISOString() : null,
  }
}
