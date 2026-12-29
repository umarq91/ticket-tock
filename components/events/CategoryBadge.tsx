// components/events/CategoryBadge.tsx

import { categoryStyle } from "@/lib/events/categoryStyle"

interface CategoryBadgeProps {
  category: string
  label: string
  className?: string
}

// The category pill on cards, the featured card and the event page: the
// category's own icon and colour on a solid dark background (so the logo on
// the automatic cover never shows through). No hooks, so it works in
// server and client components.
export function CategoryBadge({
  category,
  label,
  className = "px-3 py-1 text-xs",
}: CategoryBadgeProps) {
  const { icon: Icon, color } = categoryStyle(category)

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border bg-[#0b0c10] font-extrabold ${className}`}
      style={{ color, borderColor: `${color}8C` }}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
      {label}
    </span>
  )
}
