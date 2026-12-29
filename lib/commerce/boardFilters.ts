import { RESALE_CATEGORIES, type ResaleCategory } from "./resaleCategories"

export interface BoardFilters {
  category?: ResaleCategory
  budget?: number
  sort?: "low" | "high"
  page?: number
}

export function parseBoardFilters(read: (key: string) => string): BoardFilters {
  const category = RESALE_CATEGORIES.find(key => key === read("category"))
  const budget = Number(read("budget"))
  const sort = read("sort")
  const page = Number(read("page"))
  return {
    category,
    budget: [500, 1000, 2000, 5000].includes(budget) ? budget : undefined,
    sort: sort === "low" || sort === "high" ? sort : undefined,
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
  }
}

export function boardPage<T extends {category?: string; buyerTotal: number; currency: string}>(
  inventory: T[], state: BoardFilters,
) {
  const matches = inventory.filter(entry =>
    (!state.category || (entry.category ?? "other") === state.category) &&
    (!state.budget || (entry.currency === "MXN" && entry.buyerTotal <= state.budget * 100)))
  if (state.sort) {
    const direction = state.sort === "low" ? 1 : -1
    matches.sort((a, b) => direction * (a.buyerTotal - b.buyerTotal))
  }
  const size = 12
  const pages = Math.max(1, Math.ceil(matches.length / size))
  const page = Math.min(state.page ?? 1, pages)
  return { entries: matches.slice((page - 1) * size, page * size), total: matches.length, pages, page }
}
