// components/events/CategoryCover.tsx

import { categoryStyle } from "@/lib/events/categoryStyle"

interface CategoryCoverProps {
  category: string
  // Tailwind size for the icon (cards h-48 w-48, featured card larger).
  iconClassName?: string
  iconOpacity?: number
}

// Artwork for events without their own photo: a bright glow in the
// category's colour with its icon drawn large, instead of the automatic
// cover (which prints the name and date the card already shows). Same look
// as the app (src/components/events/CategoryCover.tsx). No hooks, so it
// works in server and client components.
export function CategoryCover({
  category,
  iconClassName = "h-48 w-48",
  iconOpacity = 0.6,
}: CategoryCoverProps) {
  const { icon: Icon, color } = categoryStyle(category)

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0b0c10]"
      style={{
        backgroundImage: [
          `radial-gradient(80% 90% at 76% 24%, ${color} 0%, ${color}80 45%, transparent 100%)`,
          `radial-gradient(60% 70% at 10% 100%, ${color}66 0%, transparent 100%)`,
        ].join(", "),
      }}
    >
      <Icon
        className={`absolute -right-3 top-1 -rotate-12 ${iconClassName}`}
        style={{ color, opacity: iconOpacity }}
        strokeWidth={1.8}
      />
    </div>
  )
}
