// lib/events/categoryStyle.ts

import {
  Drama,
  LayoutGrid,
  Laugh,
  Moon,
  Music,
  PartyPopper,
  Sparkles,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react"

import type { EventCategory } from "@/types/event"

// Every category has its own colour and icon, used wherever a category shows
// (filter chips, card badges, the featured card, the event page) so events
// can be told apart at a glance. Same values as the app
// (src/components/events/category-style.ts). Amber #FFB547 stays reserved
// for TockMission.
export const CATEGORY_STYLE: Record<
  EventCategory,
  { icon: LucideIcon; color: string }
> = {
  All: { icon: LayoutGrid, color: "#FFFFFF" },
  Sports: { icon: Trophy, color: "#45DFFF" },
  Concerts: { icon: Music, color: "#FF65D8" },
  Nightlife: { icon: Moon, color: "#B46BFF" },
  Theater: { icon: Drama, color: "#FF8F80" },
  Festivals: { icon: PartyPopper, color: "#C7FF1A" },
  Comedy: { icon: Laugh, color: "#FFE14D" },
  Family: { icon: Users, color: "#3DF5A8" },
  Other: { icon: Sparkles, color: "#A3ADBF" },
}

// Accepts "Theater" or the stored lowercase "theater".
export function categoryStyle(category: string) {
  const key = (category.charAt(0).toUpperCase() +
    category.slice(1).toLowerCase()) as EventCategory

  return CATEGORY_STYLE[key] ?? CATEGORY_STYLE.Other
}
