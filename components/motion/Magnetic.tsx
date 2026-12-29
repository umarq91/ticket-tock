"use client"

import { useRef, type ReactNode } from "react"
import { canHoverFinely } from "./useReducedMotion"

/**
 * Pulls its child a few pixels toward the pointer while hovered and springs
 * back on leave. Mouse and trackpad only; skipped under Reduce Motion.
 */
export function Magnetic({ children, strength = 0.28, max = 10, className = "" }: {
  children: ReactNode
  strength?: number
  max?: number
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)

  return (
    <span
      ref={ref}
      className={`tt-magnetic ${className}`}
      onPointerMove={event => {
        const node = ref.current
        if (!node || event.pointerType !== "mouse" || !canHoverFinely()) return
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        const box = node.getBoundingClientRect()
        const clamp = (value: number) => Math.max(-max, Math.min(max, value))
        node.style.setProperty("--mx", `${clamp((event.clientX - box.left - box.width / 2) * strength)}px`)
        node.style.setProperty("--my", `${clamp((event.clientY - box.top - box.height / 2) * strength)}px`)
        node.dataset.active = "true"
      }}
      onPointerLeave={() => {
        const node = ref.current
        if (!node) return
        node.style.setProperty("--mx", "0px")
        node.style.setProperty("--my", "0px")
        node.dataset.active = "false"
      }}
    >
      {children}
    </span>
  )
}
