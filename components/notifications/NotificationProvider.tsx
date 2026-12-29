"use client"

import { useSession } from "next-auth/react"
import { usePathname, useRouter } from "next/navigation"
import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore,
  type ReactNode,
} from "react"

import type { NotificationItem } from "@/lib/notifications/types"

import { EMPTY_INBOX, InboxClient, type InboxSnapshot } from "./inboxClient"

interface Notifications extends InboxSnapshot {
  inbox: InboxClient
  signedIn: boolean
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
}

const NotificationContext = createContext<Notifications | null>(null)

export function useNotifications() {
  const value = useContext(NotificationContext)
  if (!value) throw new Error("useNotifications needs NotificationProvider")
  return value
}

/**
 * One inbox for the bell, the toast and the notifications page.
 *
 * `renderedAt` comes from the root layout, so it changes whenever an action
 * calls router.refresh(): what the person just did shows up here at once.
 */
export function NotificationProvider({ renderedAt, children }: { renderedAt: number, children: ReactNode }) {
  const { data: session } = useSession()
  const userId = session?.user?.id ?? null
  const pathname = usePathname()
  const router = useRouter()

  // A new person gets a new inbox; nothing carries over.
  const inbox = useMemo(() => new InboxClient(userId), [userId])
  const snapshot = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot, () => EMPTY_INBOX)

  useEffect(() => inbox.start(), [inbox])
  useEffect(() => inbox.refresh(), [inbox, pathname, renderedAt])

  // The other side did something about the page being viewed: show it. Only for
  // something new, so the check that follows the refresh ends here.
  useEffect(() => inbox.onArrival(items => {
    const itsOwnPage = (item: NotificationItem) => new URL(item.href, window.location.href).pathname === pathname
    if (items.some(itsOwnPage)) router.refresh()
  }), [inbox, router, pathname])

  // Remembers where it was opened, so going to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const panelOpen = userId !== null && openOn !== null && openOn === pathname
  const setPanelOpen = useCallback((open: boolean) => {
    // The panel shows the new ones, so they need no toast after it.
    inbox.dismissArrivals()
    setOpenOn(open ? pathname : null)
  }, [inbox, pathname])

  const value = useMemo(
    () => ({ ...snapshot, inbox, signedIn: userId !== null, panelOpen, setPanelOpen }),
    [snapshot, inbox, userId, panelOpen, setPanelOpen],
  )
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}
