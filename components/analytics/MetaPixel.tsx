// components/analytics/MetaPixel.tsx

"use client"

import {
  usePathname,
} from "next/navigation"
import {
  useEffect,
  useRef,
} from "react"

import {
  getMetaPixelId,
} from "@/lib/metaPixel"

type QueuedFbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: QueuedFbq
  loaded: boolean
  version: string
}

// Meta's standard pixel snippet, written out so it needs no inline script tag:
// a queue that collects calls until fbevents.js has loaded.
function loadPixel(pixelId: string) {
  if (window.fbq) {
    return
  }

  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) {
      fbq.callMethod(...args)
    } else {
      fbq.queue.push(args)
    }
  } as QueuedFbq

  fbq.push = fbq
  fbq.loaded = true
  fbq.version = "2.0"
  fbq.queue = []

  const pixelWindow = window as unknown as { _fbq?: QueuedFbq }
  pixelWindow._fbq = fbq
  window.fbq = fbq as unknown as Window["fbq"]

  const script = document.createElement("script")
  script.async = true
  script.src = "https://connect.facebook.net/en_US/fbevents.js"
  document.head.appendChild(script)

  window.fbq?.("init", pixelId)
}

/**
 * Loads the Meta pixel once and sends a PageView on the first page and on
 * every page change after it (the site changes pages without a full reload).
 */
export function MetaPixel() {
  const pathname = usePathname()
  const pixelId = getMetaPixelId()
  const lastTracked = useRef<string | null>(null)

  useEffect(() => {
    if (!pixelId) {
      return
    }

    try {
      loadPixel(pixelId)

      if (lastTracked.current !== pathname) {
        lastTracked.current = pathname
        window.fbq?.("track", "PageView")
      }
    } catch {
      // Tracking must never break the page.
    }
  }, [pixelId, pathname])

  return null
}
