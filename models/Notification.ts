// models/Notification.ts
//
// One in-app notification for one person. Rows are written by
// lib/notifications/sync.ts, which works out from the record itself (an
// order, a listing, a support ticket…) who should know what.
//
// The text is not stored: `type` and `params` are translated when shown, so
// changing the site's language also changes older notifications.

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export type NotificationParams = Record<string, string | number | null>

export interface INotification {
  userId: Types.ObjectId
  // "<subjectKind>:<subjectId>:<name>", unique per person: writing the same
  // notification twice (a webhook replay, the scheduled job) changes nothing.
  key: string
  subjectKind: string
  subjectId: string
  type: string
  params: NotificationParams
  href: string
  // When it last happened. A newer time makes it unread again.
  at: Date
  readAt: Date | null
  // Something this person must do. Stays open, read or not, until the
  // record shows it is done (resolvedAt).
  action: boolean
  dueAt: Date | null
  resolvedAt: Date | null
  // Open actions never expire; everything else is deleted after a year.
  expireAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    key: { type: String, required: true, maxlength: 200 },
    subjectKind: { type: String, required: true },
    subjectId: { type: String, required: true },
    type: { type: String, required: true },
    params: { type: Schema.Types.Mixed, default: {} },
    href: { type: String, required: true },
    at: { type: Date, required: true },
    readAt: { type: Date, default: null },
    action: { type: Boolean, required: true, default: false },
    dueAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    expireAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, minimize: false },
)

NotificationSchema.index({ userId: 1, key: 1 }, { unique: true })
NotificationSchema.index({ userId: 1, at: -1, _id: -1 })
NotificationSchema.index({ userId: 1, action: 1, resolvedAt: 1, readAt: 1 })
NotificationSchema.index({ subjectKind: 1, subjectId: 1 })
// The scheduled job's list of records with something still open.
NotificationSchema.index({ subjectKind: 1, action: 1, resolvedAt: 1 })
NotificationSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 })

const Notification =
  (models.Notification as Model<INotification> | undefined) ??
  model<INotification>("Notification", NotificationSchema)

export default Notification
