import type { ReactNode } from "react"

import { AuthFrame } from "./AuthFrame"

interface AuthLayoutProps {
  title: string
  children: ReactNode
  promoter?: boolean
}

/** Keep the sign-in and sign-up form in focus at every screen width. */
export function AuthLayout({ title, children }: AuthLayoutProps) {
  return <AuthFrame title={title}>{children}</AuthFrame>
}
