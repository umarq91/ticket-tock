// lib/auth/requireCurrentUser.ts

import "server-only"

import {
  redirect,
} from "next/navigation"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import User, {
  type UserRole,
} from "@/models/User"

export async function requireCurrentUser() {
  const session =
    await auth()

  if (!session?.user?.id) {
    redirect("/signin")
  }

  await dbConnect()

  const user =
    await User.findById(
      session.user.id,
    )
      .select(
        [
          "name",
          "email",
          "image",
          "role",
          "accountStatus",
          "promoterStatus",
          "emailVerified",
          "lastLoginAt",
          "sessionVersion",
          "createdAt",
        ].join(" "),
      )
      .lean()

  if (!user) {
    redirect("/signin")
  }

  if (
    user.accountStatus !==
    "active"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  const databaseSessionVersion =
    user.sessionVersion ?? 0

  if (
    session.user.sessionVersion !==
    databaseSessionVersion
  ) {
    redirect(
      "/signin?reason=session-expired",
    )
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    image: user.image,
    role: user.role,
    accountStatus:
      user.accountStatus,
    promoterStatus:
      user.promoterStatus,
    emailVerified:
      user.emailVerified,
    lastLoginAt:
      user.lastLoginAt,
    createdAt:
      user.createdAt,
    sessionVersion:
      databaseSessionVersion,
  }
}

export async function requireRole(
  allowedRoles: UserRole[],
) {
  const user =
    await requireCurrentUser()

  if (
    !allowedRoles.includes(
      user.role,
    )
  ) {
    redirect(
      "/unauthorised",
    )
  }

  return user
}