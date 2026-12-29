// The browser's copy of one person's notifications: when to ask the server,
// what is new since last time, and marking as read without waiting.
//
// Lives outside React (NotificationProvider subscribes to it), one per
// signed-in person, so signing out or switching account leaves nothing behind.
import type { NotificationCounts, NotificationItem, NotificationPage } from "@/lib/notifications/types"

import { applyRead, isOpen, readKey, type NotificationView, type NotificationWindow } from "./windows"

export const RECENT_LIMIT = 20
export const TODO_LIMIT = 50

const POLL_MS = 30_000
const MAX_RETRY_MS = 5 * 60_000
const TIMEOUT_MS = 15_000
// Triggers that come together (navigation, focus, refresh) share one request.
const SETTLE_MS = 60

export interface InboxSnapshot {
  status: "loading" | "ready" | "error"
  // How many times the server has answered.
  checks: number
  recent: NotificationWindow
  todos: NotificationWindow
  counts: NotificationCounts
  // Marked as read here; older pages on screen use it too.
  readKeys: ReadonlySet<string>
  // New since the last check in this tab, for the toast.
  arrivals: NotificationItem[]
}

const NOTHING: NotificationWindow = { items: [], nextCursor: null }

export const EMPTY_INBOX: InboxSnapshot = {
  status: "loading",
  checks: 0,
  recent: NOTHING,
  todos: NOTHING,
  counts: { todo: 0, unread: 0 },
  readKeys: new Set(),
  arrivals: [],
}

class SignedOutError extends Error {}

export async function fetchNotifications(
  { view, limit, cursor }: { view: NotificationView, limit: number, cursor?: string | null },
  signal?: AbortSignal,
): Promise<NotificationPage> {
  const query = new URLSearchParams({ view, limit: String(limit) })
  if (cursor) query.set("cursor", cursor)
  const response = await fetch(`/api/notifications?${query}`, { cache: "no-store", signal })
  if (response.status === 401) throw new SignedOutError()
  if (!response.ok) throw new Error(`Notifications: ${response.status}`)
  return (await response.json()).data
}

export class InboxClient {
  private snapshot = EMPTY_INBOX
  private listeners = new Set<() => void>()
  private arrivalListeners = new Set<(items: NotificationItem[]) => void>()

  private running = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private request: AbortController | null = null
  private failures = 0
  // Saves in progress. An answer from before a save would undo it on screen.
  private saving = 0
  // Something asked for a check while one could not start.
  private stale = false

  // Every notification seen in this tab, to tell what is new.
  private known = new Map<string, { at: string, open: boolean }>()
  private seeded = false

  constructor(readonly userId: string | null) {}

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Called with what just arrived. Never for what was there on first load. */
  onArrival = (listener: (items: NotificationItem[]) => void) => {
    this.arrivalListeners.add(listener)
    return () => { this.arrivalListeners.delete(listener) }
  }

  /** Keeps the inbox up to date until the returned function is called. */
  start = () => {
    if (!this.userId) return
    this.running = true
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "tt:notifications") this.refresh()
    }
    // Missing on plain http and in some private windows.
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
    document.addEventListener("visibilitychange", this.refresh)
    window.addEventListener("focus", this.refresh)
    window.addEventListener("tt:notifications", this.refresh)
    worker?.addEventListener("message", onMessage)
    this.refresh()

    return () => {
      this.running = false
      clearTimeout(this.timer)
      this.cancel()
      document.removeEventListener("visibilitychange", this.refresh)
      window.removeEventListener("focus", this.refresh)
      window.removeEventListener("tt:notifications", this.refresh)
      worker?.removeEventListener("message", onMessage)
    }
  }

  /** Checks for news soon. Safe to call as often as needed. */
  refresh = () => {
    if (!this.running) return
    if (this.request || this.saving || document.hidden) this.stale = true
    else this.schedule(SETTLE_MS)
  }

  /** Notifications shown by a page, so they are not announced as new. */
  remember = (items: NotificationItem[]) => {
    for (const item of items) {
      const known = this.known.get(item.id)
      if (!known || known.at < item.at) this.known.set(item.id, { at: item.at, open: isOpen(item) })
    }
  }

  markRead = (item: NotificationItem) => {
    if (item.read || this.snapshot.readKeys.has(readKey(item))) return
    const { counts } = this.snapshot
    void this.save({ ids: [item.id] }, [readKey(item)], {
      todo: counts.todo,
      unread: item.action ? counts.unread : Math.max(0, counts.unread - 1),
    })
  }

  /** Everything seen so far. Things to do stay open. */
  markAllRead = () => {
    let before = ""
    const keys: string[] = []
    for (const [id, { at }] of this.known) {
      if (at > before) before = at
      const key = readKey({ id, at })
      if (!this.snapshot.readKeys.has(key)) keys.push(key)
    }
    if (before) void this.save({ before }, keys, { todo: this.snapshot.counts.todo, unread: 0 })
  }

  /** Puts the toast away. The notifications themselves are not touched. */
  dismissArrivals = (items = this.snapshot.arrivals) => {
    if (!items.length) return
    const keys = new Set(items.map(readKey))
    this.update({ arrivals: this.snapshot.arrivals.filter(item => !keys.has(readKey(item))) })
  }

  private update(change: Partial<InboxSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change }
    this.listeners.forEach(listener => listener())
  }

  private schedule(ms: number) {
    clearTimeout(this.timer)
    if (this.running) this.timer = setTimeout(this.check, ms)
  }

  private cancel() {
    if (!this.request) return
    this.request.abort()
    this.request = null
    this.stale = true
  }

  private check = async () => {
    // Hidden tabs wait: coming back to the tab checks at once.
    if (!this.running || this.saving || document.hidden) {
      this.stale = true
      return
    }
    this.stale = false
    const request = new AbortController()
    this.request = request
    const timeout = setTimeout(() => request.abort(), TIMEOUT_MS)
    let wait: number | null = POLL_MS
    try {
      const page = await fetchNotifications({ view: "all", limit: RECENT_LIMIT }, request.signal)
      const open = page.items.filter(isOpen)
      // Older things to do are not on the first page.
      const todos = page.counts.todo > open.length
        ? await fetchNotifications({ view: "todo", limit: TODO_LIMIT }, request.signal)
        : { items: open, nextCursor: null }
      if (this.request !== request) return
      this.failures = 0
      this.receive(page, todos)
    } catch (error) {
      if (this.request !== request) return
      if (error instanceof SignedOutError) {
        // The session ended elsewhere: show nothing, and stop asking.
        this.known.clear()
        this.seeded = false
        wait = null
        this.snapshot = EMPTY_INBOX
        this.update({ status: "error" })
      } else {
        this.failures += 1
        wait = Math.min(POLL_MS * 2 ** this.failures, MAX_RETRY_MS)
        if (this.snapshot.status !== "ready") this.update({ status: "error" })
      }
    } finally {
      clearTimeout(timeout)
      if (this.request === request) {
        this.request = null
        if (wait !== null) this.schedule(this.stale && !this.failures ? SETTLE_MS : wait)
      }
    }
  }

  private receive(page: NotificationPage, todos: NotificationWindow) {
    const items = [...new Map([...page.items, ...todos.items].map(item => [item.id, item])).values()]
    const newest = [...this.known.values()].reduce((latest, { at }) => at > latest ? at : latest, "")

    const isNew = (item: NotificationItem) => {
      if (item.read || (item.action && !isOpen(item))) return false
      const known = this.known.get(item.id)
      // With more things to do than fit, an old one can move into the list.
      if (!known) return !todos.nextCursor || item.at >= newest
      return item.at > known.at || (isOpen(item) && !known.open)
    }
    const arrived = this.seeded ? items.filter(isNew) : []

    // No save is in progress, so the server's answer is the truth.
    const readKeys = new Set(this.snapshot.readKeys)
    for (const item of items) {
      if (!item.read) readKeys.delete(readKey(item))
      this.known.set(item.id, { at: item.at, open: isOpen(item) })
    }
    this.seeded = true

    const latest = new Map(items.map(item => [item.id, item]))
    const waiting = this.snapshot.arrivals.filter(item => {
      const now = latest.get(item.id) ?? item
      return now.at === item.at && !now.read && !now.resolvedAt && !arrived.includes(now)
    })

    this.update({
      status: "ready",
      checks: this.snapshot.checks + 1,
      recent: { items: page.items, nextCursor: page.nextCursor },
      todos: { items: todos.items, nextCursor: todos.nextCursor },
      counts: page.counts,
      readKeys,
      // The same list when nothing changed, so the toast's time keeps running.
      arrivals: arrived.length || waiting.length !== this.snapshot.arrivals.length
        ? [...arrived, ...waiting]
        : this.snapshot.arrivals,
    })
    if (arrived.length) this.arrivalListeners.forEach(listener => listener(arrived))
  }

  private async save(body: { ids: string[] } | { before: string }, keys: string[], counts: NotificationCounts) {
    this.cancel()
    clearTimeout(this.timer)
    this.saving += 1
    const before = this.snapshot
    const readKeys = new Set([...before.readKeys, ...keys])
    this.update({
      counts,
      readKeys,
      recent: { ...before.recent, items: applyRead(before.recent.items, readKeys) },
      todos: { ...before.todos, items: applyRead(before.todos.items, readKeys) },
      arrivals: before.arrivals.filter(item => !readKeys.has(readKey(item))),
    })
    try {
      const response = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        // Finishes even if the click leaves the page.
        keepalive: true,
      })
      if (!response.ok) throw new Error(`Notifications: ${response.status}`)
      const { data } = await response.json()
      if (this.saving === 1) this.update({ counts: data.counts })
    } catch {
      // Not saved: show them as unread again and ask the server.
      const failed = new Set(keys)
      const unread = (items: NotificationItem[]) =>
        items.map(item => failed.has(readKey(item)) ? { ...item, read: false } : item)
      this.update({
        counts: before.counts,
        readKeys: new Set([...this.snapshot.readKeys].filter(key => !failed.has(key))),
        recent: { ...this.snapshot.recent, items: unread(this.snapshot.recent.items) },
        todos: { ...this.snapshot.todos, items: unread(this.snapshot.todos.items) },
      })
      this.stale = true
    } finally {
      this.saving -= 1
      if (!this.saving) this.schedule(this.stale ? SETTLE_MS : POLL_MS)
    }
  }
}
