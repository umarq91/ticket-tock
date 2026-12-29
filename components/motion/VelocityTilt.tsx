"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { canHoverFinely } from "./useReducedMotion"

/**
 * Tilts its content with the pointer's speed, like a card dragged across a
 * table, plus a gentle lean toward the pointer and a lime glare. It eases
 * back to flat when the pointer stops or leaves. Mouse/trackpad only.
 */
export function VelocityTilt({ children, className = "", max = 7, glare = true }: {
  children: ReactNode
  className?: string
  max?: number
  glare?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const state = useRef({ last: { x: 0, y: 0, t: 0 }, vx: 0, lean: { x: 0, y: 0 }, rz: 0, ry: 0, rx: 0, frame: 0, inside: false })

  useEffect(() => () => cancelAnimationFrame(state.current.frame), [])

  function loop() {
    const node = ref.current
    const s = state.current
    if (!node) return
    s.vx *= 0.88
    const targetZ = Math.max(-max, Math.min(max, s.vx * 1.6))
    const targetY = s.inside ? s.lean.x * (max * 0.6) : 0
    const targetX = s.inside ? -s.lean.y * (max * 0.5) : 0
    s.rz += (targetZ * 0.5 - s.rz) * 0.18
    s.ry += (targetY + targetZ * 0.4 - s.ry) * 0.14
    s.rx += (targetX - s.rx) * 0.14
    node.style.setProperty("--rz", `${s.rz.toFixed(3)}deg`)
    node.style.setProperty("--ry", `${s.ry.toFixed(3)}deg`)
    node.style.setProperty("--rx", `${s.rx.toFixed(3)}deg`)
    const settled = !s.inside && Math.abs(s.rz) < 0.02 && Math.abs(s.ry) < 0.02 && Math.abs(s.rx) < 0.02
    if (settled) {
      node.style.setProperty("--rz", "0deg"); node.style.setProperty("--ry", "0deg"); node.style.setProperty("--rx", "0deg")
      s.frame = 0
      return
    }
    s.frame = requestAnimationFrame(loop)
  }

  return (
    <div
      ref={ref}
      className={`tt-tilt relative ${className}`}
      onPointerMove={event => {
        if (event.pointerType !== "mouse" || !canHoverFinely() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        const node = ref.current!
        const s = state.current
        const now = performance.now()
        const dt = Math.max(8, now - s.last.t)
        if (s.last.t) s.vx = s.vx * 0.6 + ((event.clientX - s.last.x) / dt) * 16 * 0.4
        s.last = { x: event.clientX, y: event.clientY, t: now }
        const box = node.getBoundingClientRect()
        s.lean = { x: (event.clientX - box.left) / box.width - 0.5, y: (event.clientY - box.top) / box.height - 0.5 }
        s.inside = true
        node.style.setProperty("--gx", `${(s.lean.x + 0.5) * 100}%`)
        node.style.setProperty("--gy", `${(s.lean.y + 0.5) * 100}%`)
        node.style.setProperty("--glare", "1")
        if (!s.frame) s.frame = requestAnimationFrame(loop)
      }}
      onPointerLeave={() => {
        const s = state.current
        s.inside = false
        s.last.t = 0
        ref.current?.style.setProperty("--glare", "0")
        if (!s.frame) s.frame = requestAnimationFrame(loop)
      }}
    >
      {children}
      {glare && <span aria-hidden className="tt-tilt__glare" />}
    </div>
  )
}
