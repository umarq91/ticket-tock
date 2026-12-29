"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({ children, className = "", index = 0, as: Tag = "div" }: { children: ReactNode, className?: string, index?: number, as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setShown(true); observer.disconnect() }
    }, { rootMargin: "0px 0px -8% 0px" })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return (
    <Tag ref={ref as never} className={`tt-reveal ${className}`} data-shown={shown} style={{ "--i": index } as React.CSSProperties}>
      {children}
    </Tag>
  )
}
