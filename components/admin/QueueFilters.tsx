import { TabPill } from "@/components/motion"

// URL-backed queues keep the selection across refreshes after an admin decision.
// Rendered on the server: hrefs are worked out here and the gliding pill
// (TabPill) only receives plain links.
export function QueueFilters({ label, options, active, hrefFor, counts }: {
  label: string
  options: readonly { value: string; label: string }[]
  active: string
  hrefFor: (value: string) => string
  // Optional item counts per queue value, shown as a small badge.
  counts?: Partial<Record<string, number>>
}) {
  return (
    <nav aria-label={label} className="max-w-full">
      <TabPill
        label={label}
        value={active}
        items={options.map(option => ({
          value: option.value,
          label: option.label,
          href: hrefFor(option.value),
          count: counts?.[option.value],
        }))}
      />
    </nav>
  )
}
