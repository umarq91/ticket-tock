// Decorative artwork is tied to a show, never to a seller or private evidence.
export function EventPrint({ title, startsAt, className }: {
  title: string
  startsAt: string
  className: string
}) {
  const key = title.trim().normalize("NFC").toLowerCase() + Date.parse(startsAt)
  let seed = 0
  for (const char of key) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0
  const variant = (seed ^ (seed >>> 16)) & 3
  return (
    <span aria-hidden="true" className={`tt-event-print ${className}`}
      style={{ backgroundPosition: ["0% 0%", "100% 0%", "0% 100%", "100% 100%"][variant] }} />
  )
}
