"use client"

import { useSyncExternalStore } from "react"

// One clock for every "5 min ago" and "Due in 3 h" on screen.
let now = 0
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function tick() {
  now = Date.now()
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    tick()
    timer = setInterval(tick, 30_000)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) clearInterval(timer)
  }
}

function read() {
  return now || (now = Date.now())
}

/** The current time, updated twice a minute. `initial` is the server's time, used until the page is interactive. */
export function useClock(initial = 0) {
  return useSyncExternalStore(subscribe, read, () => initial)
}
