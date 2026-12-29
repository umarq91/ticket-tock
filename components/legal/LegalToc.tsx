"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

import { Expandable } from "@/components/motion"

interface TocSection {
  id: string
  title: string
}

/** Finds the section currently being read (the last heading above the upper third). */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0] ?? "")
  useEffect(() => {
    const nodes = ids.map(id => document.getElementById(id)).filter((node): node is HTMLElement => Boolean(node))
    if (!nodes.length) return
    const visible = new Set<string>()
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target.id)
        else visible.delete(entry.target.id)
      }
      const first = ids.find(id => visible.has(id))
      if (first) setActive(first)
    }, { rootMargin: "-96px 0px -60% 0px" })
    nodes.forEach(node => observer.observe(node))
    return () => observer.disconnect()
  }, [ids])
  return active
}

/** Sticky "On this page" list for desktop; a lime bar glides to the section being read. */
export function LegalTocDesktop({ sections, title }: { sections: TocSection[], title: string }) {
  const ids = useStableIds(sections)
  const active = useActiveSection(ids)
  const list = useRef<HTMLOListElement>(null)
  const [bar, setBar] = useState<{ y: number, h: number } | null>(null)

  useLayoutEffect(() => {
    const link = list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(active)}"]`)
    if (!link) return
    setBar({ y: link.offsetTop, h: link.offsetHeight })
    link.scrollIntoView?.({ block: "nearest" })
  }, [active])

  return (
    <nav aria-label={title}>
      <p className="text-xs font-bold tracking-wider text-muted uppercase">{title}</p>
      <ol ref={list} className="relative mt-3 max-h-[calc(100dvh-16rem)] overflow-y-auto overscroll-contain border-l border-line pr-2">
        {bar && (
          <span
            aria-hidden="true"
            className="absolute -left-px top-0 w-0.5 rounded-full bg-lime transition-[transform,height] duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] motion-reduce:transition-none"
            style={{ transform: `translateY(${bar.y}px)`, height: bar.h }}
          />
        )}
        {sections.map(section => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              data-id={section.id}
              aria-current={active === section.id ? "location" : undefined}
              className="block py-1.5 pl-4 text-sm leading-5 text-muted transition-colors hover:text-white aria-[current=location]:font-semibold aria-[current=location]:text-white"
            >
              {section.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Collapsible "Jump to a section" list for phones and tablets. */
export function LegalTocMobile({ sections, title, meta }: { sections: TocSection[], title: string, meta: string }) {
  return (
    <nav aria-label={title} className="rounded-md border border-line bg-surface px-4">
      <Expandable
        summary={<span className="text-sm font-semibold text-white">{title}</span>}
        meta={meta}
        summaryClassName="min-h-12"
      >
        <ol className="tt-stagger border-t border-line py-2">
          {sections.map((section, index) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="flex min-h-11 items-baseline gap-3 py-2 text-sm text-muted hover:text-lime">
                <span className="tt-mono w-6 shrink-0 text-xs text-white/50">{String(index + 1).padStart(2, "0")}</span>
                <span>{section.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </Expandable>
    </nav>
  )
}

function useStableIds(sections: TocSection[]) {
  const key = sections.map(section => section.id).join("\n")
  return useMemo(() => key.split("\n"), [key])
}
