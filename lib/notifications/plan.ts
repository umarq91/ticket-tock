// lib/notifications/plan.ts
//
// Pure: compares the notifications a record calls for with the ones already
// stored, and returns the changes. Tested in scripts/test-notifications.mjs.
import type { NotificationParams } from "@/models/Notification"
import type { NotificationType } from "@/lib/notifications/types"

const DAY = 24 * 60 * 60 * 1000

// News that is already this old when first seen is not worth announcing
// (for example, records from before notifications existed).
export const STALE_NEWS_MS = 3 * DAY
export const KEEP_MS = 365 * DAY

export interface DesiredNotification {
  // A user id, every active admin, or every active admin and rep.
  to: string | "admins" | "staff"
  // Unique within the record, for example "seller:transfer".
  name: string
  type: NotificationType
  href: string
  // Dates go in as ISO text under a name ending in "At"; money as minor
  // units in `amount` with `currency`. See lib/notifications/present.ts.
  params?: NotificationParams
  // When it last happened. Later than the stored time: unread again.
  // Missing: the first time it is seen, and never again.
  at?: Date | null
  // This person has to do something. It stays open until the record no
  // longer asks for it.
  action?: boolean
  dueAt?: Date | null
}

// The same, for one person.
export type PersonalNotification = Omit<DesiredNotification, "to"> & { userId: string }

export interface StoredNotification {
  id: string
  userId: string
  name: string
  type: string
  href: string
  params: NotificationParams
  at: Date
  readAt: Date | null
  action: boolean
  dueAt: Date | null
  resolvedAt: Date | null
}

export interface NotificationPlan {
  inserts: PersonalNotification[]
  updates: { id: string, set: Record<string, unknown> }[]
}

const identity = (item: { userId: string, name: string }) => `${item.userId}|${item.name}`
const time = (date: Date | null | undefined) => date ? date.getTime() : null

function sameParams(a: NotificationParams, b: NotificationParams) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every(key => (a[key] ?? null) === (b[key] ?? null))
}

export function planNotifications(
  desired: PersonalNotification[],
  stored: StoredNotification[],
  now: Date,
): NotificationPlan {
  const plan: NotificationPlan = { inserts: [], updates: [] }
  const existing = new Map(stored.map(item => [identity(item), item]))
  const wanted = new Set<string>()
  const expiry = new Date(now.getTime() + KEEP_MS)

  for (const item of desired) {
    // Two roles in one person: the first one wins.
    if (wanted.has(identity(item))) continue
    wanted.add(identity(item))

    const current = existing.get(identity(item))
    const action = Boolean(item.action)

    if (!current) {
      const stale = item.at && now.getTime() - item.at.getTime() > STALE_NEWS_MS
      if (action || !stale) plan.inserts.push(item)
      continue
    }

    const set: Record<string, unknown> = {}
    if (current.type !== item.type) set.type = item.type
    if (current.href !== item.href) set.href = item.href
    if (!sameParams(current.params, item.params ?? {})) set.params = item.params ?? {}
    if (time(current.dueAt) !== time(item.dueAt)) set.dueAt = item.dueAt ?? null
    if (current.action !== action) {
      set.action = action
      set.expireAt = action ? null : expiry
    }

    const happenedAgain = item.at ? item.at.getTime() > current.at.getTime() : false
    const reopened = action && current.resolvedAt !== null
    if (happenedAgain) set.at = item.at
    if (happenedAgain || reopened) set.readAt = null
    if (current.resolvedAt && (reopened || happenedAgain)) set.resolvedAt = null
    if (reopened) set.expireAt = null

    if (Object.keys(set).length) plan.updates.push({ id: current.id, set })
  }

  // Done, or no longer needed: closed for everyone it was open for.
  for (const item of stored) {
    if (!item.action || item.resolvedAt || wanted.has(identity(item))) continue
    plan.updates.push({
      id: item.id,
      set: { resolvedAt: now, readAt: item.readAt ?? now, expireAt: expiry },
    })
  }

  return plan
}
