// lib/client/useHydrated.ts

"use client"

import {
  useSyncExternalStore,
} from "react"

function subscribe() {
  return () => {}
}

/**
 * False on the server and during hydration, true afterwards in the browser.
 *
 * Use it to read browser-only values (cookies, navigator, localStorage,
 * local time zone) during render without a hydration mismatch. It replaces
 * the "set state in an effect after mount" pattern with the same result:
 * the server and the first client render show the fallback, then the
 * component re-renders with the browser value.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}
