"use client"

import { useTranslations } from "next-intl"
import { useEffect, useId, useState, useSyncExternalStore } from "react"

const HEART = "M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2 0 3.5 1.1 5.1 3 1.6-1.9 3.1-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"

/**
 * A save/favourite heart that fills with lime liquid (a moving wave rises up
 * inside it) and pops a small burst when saved.
 */
export function LiquidHeart({ saved, onToggle, label, className = "" }: {
  saved: boolean
  onToggle: (next: boolean) => void
  /** What is being saved, for the accessible name (e.g. the event title). */
  label?: string
  className?: string
}) {
  const t = useTranslations("Motion")
  const clip = `tt-heart-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const [pop, setPop] = useState(false)

  useEffect(() => {
    if (!pop) return
    const timer = setTimeout(() => setPop(false), 600)
    return () => clearTimeout(timer)
  }, [pop])

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`${saved ? t("saved") : t("save")}${label ? `: ${label}` : ""}`}
      data-pop={pop}
      className={`tt-heart ${className}`}
      onClick={event => {
        event.preventDefault()
        event.stopPropagation()
        if (!saved) setPop(true)
        onToggle(!saved)
      }}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-[1.35rem] w-[1.35rem]">
        <defs><clipPath id={clip}><path d={HEART} /></clipPath></defs>
        <g clipPath={`url(#${clip})`}>
          <g className="tt-heart__liquid">
            <path className="tt-heart__wave" fill="var(--lime)" d="M0 6 Q3 4 6 6 T12 6 T18 6 T24 6 T30 6 T36 6 T42 6 T48 6 V26 H0 Z" />
          </g>
        </g>
        <path className="tt-heart__outline" d={HEART} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" style={{ transition: "stroke 200ms ease" }} />
      </svg>
      <span aria-hidden className="tt-heart__burst">
        {Array.from({ length: 8 }, (_, index) => <i key={index} style={{ "--a": `${index * 45}deg` } as React.CSSProperties} />)}
      </span>
    </button>
  )
}

/* Saved items kept in this browser (localStorage), shared across components. */
const listeners = new Set<() => void>()
function read(key: string): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") } catch { return [] }
}
const cache = new Map<string, { raw: string | null, value: string[] }>()
function snapshot(key: string) {
  const raw = localStorage.getItem(key)
  const hit = cache.get(key)
  if (hit && hit.raw === raw) return hit.value
  const value = read(key)
  cache.set(key, { raw, value })
  return value
}
const EMPTY: string[] = []

/** [savedIds, toggle(id)] for a localStorage list under key. */
export function useSavedIds(key = "tickettock:saved") {
  const ids = useSyncExternalStore(
    callback => {
      listeners.add(callback)
      window.addEventListener("storage", callback)
      return () => { listeners.delete(callback); window.removeEventListener("storage", callback) }
    },
    () => snapshot(key),
    () => EMPTY,
  )
  function toggle(id: string, next?: boolean) {
    const current = read(key)
    const on = next ?? !current.includes(id)
    const updated = on ? [...new Set([...current, id])] : current.filter(entry => entry !== id)
    localStorage.setItem(key, JSON.stringify(updated.slice(-200)))
    listeners.forEach(listener => listener())
  }
  return [ids, toggle] as const
}
