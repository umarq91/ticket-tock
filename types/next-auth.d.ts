// types/next-auth.d.ts

import type {
  DefaultSession,
} from "next-auth"

import type {
  AccountStatus,
  PromoterStatus,
  UserRole,
} from "@/models/User"

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      role: UserRole
      accountStatus:
      AccountStatus
      promoterStatus:
      PromoterStatus
      sessionVersion: number
    } & DefaultSession["user"]
  }

  interface User {
    role: UserRole
    accountStatus:
    AccountStatus
    promoterStatus:
    PromoterStatus
    sessionVersion: number
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string
    role: UserRole
    accountStatus:
    AccountStatus
    promoterStatus:
    PromoterStatus
    sessionVersion: number
  }
}

export { }