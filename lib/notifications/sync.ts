// lib/notifications/sync.ts
//
// In-app notifications. After a record changes, call
//
//   await syncNotifications("resale_order", orderId)
//
// It reads the record, works out who should know what
// (lib/notifications/subjects), and writes only the difference. So it is safe
// to call too often, from a repeated webhook, or from two servers at once,
// and a thing to do closes by itself, for everyone, once it is done.
//
// Call it after the change is saved (after the transaction, not inside it).
// It never throws: a notification must not undo or fail a sale. Anything
// missed is picked up by the scheduled job (sweepNotifications).
import "server-only"

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import {
  KEEP_MS,
  planNotifications,
  type DesiredNotification,
  type PersonalNotification,
} from "@/lib/notifications/plan"
import { SUBJECTS, type SubjectKind } from "@/lib/notifications/subjects"
import Notification, { type NotificationParams } from "@/models/Notification"
import User from "@/models/User"

// Who the staff are, looked up once per call (or per run of the job).
class Recipients {
  private staff: Promise<{ id: string, admin: boolean }[]> | null = null

  private load() {
    this.staff ??= User.find({ role: { $in: ["admin", "rep"] }, accountStatus: "active" })
      .select("_id role").lean()
      .then(users => users.map(user => ({ id: user._id.toString(), admin: user.role === "admin" })))
    return this.staff
  }

  async expand(items: DesiredNotification[]) {
    const result: PersonalNotification[] = []
    for (const { to, ...item } of items) {
      if (to === "admins" || to === "staff") {
        for (const person of await this.load()) {
          if (to === "staff" || person.admin) result.push({ ...item, userId: person.id })
        }
      } else if (Types.ObjectId.isValid(to)) {
        result.push({ ...item, userId: to })
      }
    }
    return result
  }
}

function document(kind: string, subjectId: string, item: PersonalNotification, now: Date) {
  return {
    userId: new Types.ObjectId(item.userId),
    key: `${kind}:${subjectId}:${item.name}`,
    subjectKind: kind,
    subjectId,
    type: item.type,
    params: item.params ?? {},
    href: item.href,
    at: item.at ?? now,
    readAt: null,
    action: Boolean(item.action),
    dueAt: item.dueAt ?? null,
    resolvedAt: null,
    expireAt: item.action ? null : new Date(now.getTime() + KEEP_MS),
  }
}

async function syncSubject(kind: SubjectKind, subjectId: string, recipients: Recipients, now: Date) {
  const [found, stored] = await Promise.all([
    SUBJECTS[kind].describe(subjectId, now),
    Notification.find({ subjectKind: kind, subjectId }).lean(),
  ])
  const desired = await recipients.expand(found)
  const prefix = `${kind}:${subjectId}:`
  const { inserts, updates } = planNotifications(
    desired,
    stored.map(item => ({
      ...item,
      id: item._id.toString(),
      userId: item.userId.toString(),
      name: item.key.slice(prefix.length),
    })),
    now,
  )
  if (!inserts.length && !updates.length) return 0

  await Notification.bulkWrite([
    ...inserts.map(item => {
      const value = document(kind, subjectId, item, now)
      return {
        updateOne: {
          // Two calls at once: the second finds it already there.
          filter: { userId: value.userId, key: value.key },
          update: { $setOnInsert: value },
          upsert: true,
        },
      }
    }),
    ...updates.map(({ id, set }) => ({
      updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: set } },
    })),
  ], { ordered: false })
  return inserts.length + updates.length
}

/** Brings one record's notifications up to date. Never throws. */
export async function syncNotifications(
  kind: SubjectKind,
  id: { toString(): string } | null | undefined,
  now = new Date(),
) {
  if (!id) return
  try {
    await dbConnect()
    await syncSubject(kind, id.toString(), new Recipients(), now)
  } catch (error) {
    console.error("Notifications not updated:", kind, id.toString(), error)
  }
}

/**
 * Tells one person about something that has no record of its own to read back
 * (for example, a changed password). `name` must be unique for the event.
 * Never throws.
 */
export async function notifyUser(
  userId: { toString(): string } | null | undefined,
  item: { name: string, type: DesiredNotification["type"], href: string, params?: NotificationParams },
  now = new Date(),
) {
  if (!userId || !Types.ObjectId.isValid(userId.toString())) return
  try {
    await dbConnect()
    const value = document("user", userId.toString(), { ...item, userId: userId.toString() }, now)
    await Notification.updateOne(
      { userId: value.userId, key: value.key },
      { $setOnInsert: value },
      { upsert: true },
    )
  } catch (error) {
    console.error("Notification not saved:", item.type, userId.toString(), error)
  }
}

const SWEEP_LIMIT = 1000
const SWEEP_BATCH = 10

/**
 * The scheduled job: every record that asks something of someone, plus every
 * record with something still open. Announces what a crash or a bulk update
 * missed, sends time-based reminders, and closes what is done.
 */
export async function sweepNotifications(now = new Date()) {
  await dbConnect()
  const summary = { checked: 0, changed: 0, failed: 0 }
  const recipients = new Recipients()

  for (const kind of Object.keys(SUBJECTS) as SubjectKind[]) {
    let ids: string[]
    try {
      const [active, open] = await Promise.all([
        SUBJECTS[kind].active(now, SWEEP_LIMIT),
        Notification.distinct("subjectId", { subjectKind: kind, action: true, resolvedAt: null }),
      ])
      ids = [...new Set([...active, ...open])]
    } catch (error) {
      summary.failed += 1
      console.error("Notification sweep could not list records:", kind, error)
      continue
    }

    for (let start = 0; start < ids.length; start += SWEEP_BATCH) {
      await Promise.all(ids.slice(start, start + SWEEP_BATCH).map(async id => {
        try {
          summary.checked += 1
          summary.changed += await syncSubject(kind, id, recipients, now)
        } catch (error) {
          summary.failed += 1
          console.error("Notification sweep failed:", kind, id, error)
        }
      }))
    }
  }
  return summary
}
