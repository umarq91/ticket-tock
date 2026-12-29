// components/analytics/TrackClicks.tsx

"use client"

import {
  track,
} from "@vercel/analytics"
import {
  useEffect,
} from "react"

import {
  trackMetaEvent,
} from "@/lib/metaPixel"

/**
 * Sends a Vercel Analytics event when a visitor taps one of the links
 * that matter for growth (app store badges, sign-up, WhatsApp, explore events).
 * Uses one listener on the page, so the links themselves don't change.
 */

type TrackedClick = {
  name: string
  props?: Record<string, string>
}

function classifyLink(
  anchor: HTMLAnchorElement,
): TrackedClick | null {
  let url: URL

  try {
    url = new URL(anchor.href, window.location.href)
  } catch {
    return null
  }

  if (url.hostname === "apps.apple.com") {
    return { name: "Get the app", props: { store: "App Store" } }
  }

  if (url.hostname === "play.google.com") {
    return { name: "Get the app", props: { store: "Google Play" } }
  }

  if (
    url.hostname === "wa.me" ||
    url.hostname === "api.whatsapp.com" ||
    url.hostname.endsWith(".whatsapp.com")
  ) {
    return { name: "WhatsApp click" }
  }

  if (url.origin !== window.location.origin) {
    return null
  }

  if (url.pathname === "/signup") {
    return url.searchParams.get("role") === "promoter"
      ? { name: "Producer sign-up click" }
      : { name: "Sign-up click" }
  }

  if (url.pathname === "/events") {
    return { name: "Explore events click" }
  }

  if (url.pathname.startsWith("/events/")) {
    return { name: "Event click" }
  }

  return null
}

// Ad links carry utm_ tags (for example ?utm_source=instagram&utm_campaign=promo_test1).
// They're kept for the visit and added to every tracked click, so a sign-up
// click can be traced back to the ad or post that brought the visitor.
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const
const UTM_STORAGE_KEY = "tickettock-utm"

function rememberUtm() {
  try {
    const params = new URLSearchParams(window.location.search)
    const found: Record<string, string> = {}

    for (const key of UTM_KEYS) {
      const value = params.get(key)?.trim()

      if (value) {
        found[key] = value.slice(0, 100)
      }
    }

    if (Object.keys(found).length > 0) {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(found))
    }
  } catch {
    // Storage can be blocked; tracking still works without the tags.
  }
}

function getUtm(): Record<string, string> {
  try {
    const stored = window.sessionStorage.getItem(UTM_STORAGE_KEY)
    const parsed: unknown = stored ? JSON.parse(stored) : null

    if (!parsed || typeof parsed !== "object") {
      return {}
    }

    const utm: Record<string, string> = {}

    for (const key of UTM_KEYS) {
      const value = (parsed as Record<string, unknown>)[key]

      if (typeof value === "string" && value) {
        utm[key] = value
      }
    }

    return utm
  } catch {
    return {}
  }
}

export function TrackClicks() {
  useEffect(() => {
    rememberUtm()

    function handleClick(event: MouseEvent) {
      const target = event.target

      if (!(target instanceof Element)) {
        return
      }

      const anchor = target.closest("a[href]")

      if (!(anchor instanceof HTMLAnchorElement)) {
        return
      }

      const click = classifyLink(anchor)

      if (!click) {
        return
      }

      try {
        track(click.name, {
          ...getUtm(),
          ...click.props,
          page: window.location.pathname,
        })
      } catch {
        // Analytics must never block navigation.
      }

      // Meta ads optimize for these: someone ready to talk or to sign up as a producer.
      if (click.name === "WhatsApp click") {
        trackMetaEvent("Lead", { content_name: "WhatsApp" })
      } else if (click.name === "Producer sign-up click") {
        trackMetaEvent("Lead", { content_name: "Producer sign-up" })
      }
    }

    document.addEventListener("click", handleClick, { capture: true })

    return () => {
      document.removeEventListener("click", handleClick, { capture: true })
    }
  }, [])

  return null
}
