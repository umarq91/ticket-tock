// The catalogue of in-app notifications. Safe to import in the browser.
import { PLATFORM_NOTIFICATION_TYPES } from "./platform"
import { RESALE_NOTIFICATION_TYPES } from "./resale"

export type NotificationTone = "action" | "success" | "info" | "warning" | "danger"
export type NotificationIcon =
  | "ticket" | "transfer" | "listing" | "money" | "refund"
  | "shield" | "support" | "event" | "team" | "account" | "clock" | "gift"

export interface NotificationTypeInfo {
  tone: NotificationTone
  icon: NotificationIcon
}

export type NotificationType =
  | keyof typeof RESALE_NOTIFICATION_TYPES
  | keyof typeof PLATFORM_NOTIFICATION_TYPES

export const NOTIFICATION_TYPES: Record<string, NotificationTypeInfo> = {
  ...RESALE_NOTIFICATION_TYPES,
  ...PLATFORM_NOTIFICATION_TYPES,
}

export function notificationNamespace(type: string) {
  return type in RESALE_NOTIFICATION_TYPES ? "NoticesResale" : "NoticesPlatform"
}

// What the API sends for one notification, already in the reader's language.
export interface NotificationItem {
  id: string
  type: string
  tone: NotificationTone
  icon: NotificationIcon
  title: string
  body: string
  // The button text, for something to do ("Transfer ticket").
  cta: string | null
  href: string
  at: string
  read: boolean
  action: boolean
  dueAt: string | null
  // When an action was completed (or no longer needed).
  resolvedAt: string | null
}

export interface NotificationCounts {
  // Open things to do, read or not.
  todo: number
  // Unread news, not counting the things to do.
  unread: number
}

export interface NotificationPage {
  items: NotificationItem[]
  nextCursor: string | null
  counts: NotificationCounts
}
