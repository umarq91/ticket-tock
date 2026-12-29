"use client"

import { useEffect, useState } from "react"

/**
 * Sticky section tabs for the account page. The lime pill glides to the
 * section that is currently in view (scroll spy) and jumps there on click.
 */
export function AccountSectionNav({ sections, label }: {
  sections: { id: string, label: string }[]
  label: string
}) {
  const [active, setActive] = useState(sections[0]?.id ?? "")

  useEffect(() => {
    const nodes = sections
      .map(section => document.getElementById(section.id))
      .filter((node): node is HTMLElement => Boolean(node))
    if (!nodes.length) return
    let frame = 0
    const update = () => {
      const current = nodes.filter(node => node.getBoundingClientRect().top <= 160).at(-1) ?? nodes[0]
      setActive(current.id)
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [sections])

  return (
    <nav aria-label={label} className="sticky top-[4.5rem] z-20 -mx-4 bg-background/95 px-4 py-3 backdrop-blur-sm sm:mx-0 sm:px-0">
      <div className="flex max-w-full gap-1 overflow-x-auto">
        {sections.map(section => (
          <a
            key={section.id}
            href={`#${section.id}`}
            aria-current={active === section.id ? "location" : undefined}
            className="inline-flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-muted hover:text-white aria-[current=location]:border-lime aria-[current=location]:text-white"
          >
            {section.label}
          </a>
        ))}
      </div>
    </nav>
  )
}
