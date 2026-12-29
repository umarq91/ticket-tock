// lib/events/isDefaultCover.ts

// True for the automatic cover (/api/events/{slug}/cover, see
// lib/events/defaultCover.tsx). Cards that print their own name and date
// show the category artwork instead (components/events/CategoryCover.tsx).
// Kept apart from defaultCover.tsx, which is server-only (it draws the
// picture), so client components can use it.
export function isDefaultCover(url: string | null | undefined) {
  return Boolean(url && /\/api\/events\/[^/]+\/cover(\?|$)/.test(url))
}
