// lib/client/useCurrentTime.ts

"use client"

import {
  useSyncExternalStore,
} from "react"

// One shared clock for every component that needs the current time. It ticks
// once a second while at least one component is subscribed, and immediately
// when the page becomes visible again (browsers slow timers in background
// tabs).

const TICK_MS = 1000

const listeners =
  new Set<() => void>()

let currentTime = 0
let interval: number | undefined

function tick() {
  currentTime = Date.now()

  for (const listener of listeners) {
    listener()
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === "visible") {
    tick()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  if (interval === undefined) {
    currentTime = Date.now()

    interval = window.setInterval(
      tick,
      TICK_MS,
    )

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange,
    )
  }

  return () => {
    listeners.delete(listener)

    if (
      listeners.size === 0 &&
      interval !== undefined
    ) {
      window.clearInterval(interval)
      interval = undefined

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      )
    }
  }
}

function getSnapshot() {
  if (currentTime === 0) {
    currentTime = Date.now()
  }

  return currentTime
}

function getServerSnapshot() {
  return null
}

/**
 * The current time in milliseconds, updated every second; null on the server
 * and during hydration.
 */
export function useCurrentTime(): number | null {
  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  )
}
