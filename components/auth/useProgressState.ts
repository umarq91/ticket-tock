"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import type { ProgressState } from "@/components/motion"

/**
 * Drives a ProgressButton from an existing async flow. "success" and "error"
 * settle back to "idle" after a moment (unless sticky, e.g. while a redirect
 * that follows a success is still loading).
 */
export function useProgressState() {
  const [state, setState] = useState<ProgressState>("idle")
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const set = useCallback((next: ProgressState, sticky = false) => {
    clearTimeout(timer.current)
    setState(next)
    if (!sticky && (next === "success" || next === "error")) {
      timer.current = setTimeout(() => setState("idle"), next === "error" ? 1600 : 2200)
    }
  }, [])

  return [state, set] as const
}
