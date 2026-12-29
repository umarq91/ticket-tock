// lib/notifications/inbox.ts
//
// Reading one person's notifications. Every query is limited to their id.
import "server-only"

import { Types, type QueryFilter } from "mongoose"

import type { SupportedLocale } from "@/i18n/config"
import { dbConnect } from "@/lib/dbConnect"
import { presentNotifications } from "@/lib/notifications/present"
import type { NotificationCounts, NotificationPage } from "@/lib/notifications/types"
import Notification, { type INotification } from "@/models/Notification"

export const NOTIFICATION_VIEWS = ["all", "todo", "unread"] as const
export type NotificationView = (typeof NOTIFICATION_VIEWS)[number]

const OPEN = { action: true, resolvedAt: null } as const
const UNREAD_NEWS = { action: false, readAt: null } as const

export async function countNotifications(userId: string): Promise<NotificationCounts> {
  await dbConnect()
  const [todo, unread] = await Promise.all([
    Notification.countDocuments({ userId, ...OPEN }),
    Notification.countDocuments({ userId, ...UNREAD_NEWS }),
  ])
  return { todo, unread }
}

// "<time>_<id>" of the last item already shown.
function parseCursor(cursor: string | null) {
  const match = /^(\d{1,16})_([0-9a-f]{24})$/.exec(cursor ?? "")
  return match ? { at: new Date(Number(match[1])), id: new Types.ObjectId(match[2]) } : null
}

export async function listNotifications({ userId, view, cursor, limit, locale }: {
  userId: string
  view: NotificationView
  cursor: string | null
  limit: number
  locale: SupportedLocale
}): Promise<NotificationPage> {
  await dbConnect()
  const after = parseCursor(cursor)
  const filter: QueryFilter<INotification> = {
    userId,
    ...(view === "todo" ? OPEN : view === "unread" ? { readAt: null } : {}),
    ...(after && { $or: [{ at: { $lt: after.at } }, { at: after.at, _id: { $lt: after.id } }] }),
  }
  const [rows, counts] = await Promise.all([
    Notification.find(filter).sort({ at: -1, _id: -1 }).limit(limit + 1).lean(),
    countNotifications(userId),
  ])
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: await presentNotifications(page, locale),
    nextCursor: rows.length > limit && last ? `${last.at.getTime()}_${last._id}` : null,
    counts,
  }
}

/**
 * Marks as read: the given ids, or everything up to `before`. Things to do
 * stay open; only finishing them closes them.
 */
export async function markNotificationsRead(
  userId: string,
  target: { ids: string[] } | { before: Date },
) {
  await dbConnect()
  await Notification.updateMany(
    {
      userId,
      readAt: null,
      ...("ids" in target
        ? { _id: { $in: target.ids.map(id => new Types.ObjectId(id)) } }
        : { at: { $lte: target.before } }),
    },
    { $set: { readAt: new Date() } },
  )
  return countNotifications(userId)
}
