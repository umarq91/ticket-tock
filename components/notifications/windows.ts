// Pure helpers for lists of notifications in the browser.
import type { NotificationItem } from "@/lib/notifications/types"

// Newest first, and where the next page starts.
export interface NotificationWindow {
  items: NotificationItem[]
  nextCursor: string | null
}

export type NotificationView = "all" | "todo" | "unread"

/** Still waiting for this person, read or not. */
export function isOpen(item: NotificationItem) {
  return item.action && !item.resolvedAt
}

/** One happening of a notification: when it happens again, it is unread again. */
export function readKey(item: { id: string, at: string }) {
  return `${item.id}@${item.at}`
}

// Same order as the server: newest first, then by id.
function newestFirst(a: NotificationItem, b: NotificationItem) {
  return a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1
}

export function applyRead(items: NotificationItem[], readKeys: ReadonlySet<string>) {
  return items.map(item => !item.read && readKeys.has(readKey(item)) ? { ...item, read: true } : item)
}

/** Adds the next page to the end, without repeating anything. */
export function appendWindow(loaded: NotificationWindow, page: NotificationWindow): NotificationWindow {
  const ids = new Set(loaded.items.map(item => item.id))
  return {
    items: [...loaded.items, ...page.items.filter(item => !ids.has(item.id))],
    nextCursor: page.nextCursor,
  }
}

/**
 * Puts a newer first page on top of what is already loaded, and keeps the
 * older pages under it.
 */
export function mergeWindow(loaded: NotificationWindow, latest: NotificationWindow): NotificationWindow {
  const last = latest.items.at(-1)
  if (!latest.nextCursor) return latest
  if (!last) return loaded
  const ids = new Set(latest.items.map(item => item.id))
  // So much is new that the two no longer touch: start again from the top.
  if (!loaded.items.some(item => ids.has(item.id))) return latest
  const older = loaded.items.filter(item => !ids.has(item.id) && newestFirst(last, item) < 0)
  return {
    items: [...latest.items, ...older],
    nextCursor: older.length ? loaded.nextCursor : latest.nextCursor,
  }
}

/**
 * The Unread tab: new ones come in, but one that has just been read stays
 * where it is until the person leaves the tab.
 */
export function mergeUnread(loaded: NotificationWindow, latest: NotificationItem[]): NotificationWindow {
  const byId = new Map(latest.map(item => [item.id, item]))
  const ids = new Set(loaded.items.map(item => item.id))
  const items = loaded.items.map(item => byId.get(item.id) ?? item)
  const last = loaded.items.at(-1)
  const added = [...byId.values()].filter(item =>
    !item.read && !ids.has(item.id)
    // Older than what is loaded: it comes with "Load more".
    && !(loaded.nextCursor && last && newestFirst(last, item) < 0))
  return added.length
    ? { items: [...items, ...added].sort(newestFirst), nextCursor: loaded.nextCursor }
    : { items, nextCursor: loaded.nextCursor }
}

/** Most urgent first: by deadline, then the newest. */
export function byUrgency(items: NotificationItem[]) {
  return [...items].sort((a, b) =>
    a.dueAt === b.dueAt ? newestFirst(a, b)
      : !a.dueAt ? 1 : !b.dueAt ? -1
        : a.dueAt < b.dueAt ? -1 : 1)
}
