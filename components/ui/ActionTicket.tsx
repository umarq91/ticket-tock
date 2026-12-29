import type { ReactNode } from "react"

import styles from "./ActionTicket.module.css"

// Dark button on the lime ticket. Use with tt-secondary.
export const ticketActionClass =
  "w-full min-h-14 border-background bg-background text-lg text-white hover:border-background hover:bg-[#222326]"

// The one thing someone has to do before anything else on the page works, such
// as setting up payouts. At most one per page, so it can be loud.
export function ActionTicket({ id, eyebrow, title, body, children }: {
  id?: string
  eyebrow?: ReactNode
  title: string
  body: string
  /** The action, shown on the ticket's stub. */
  children: ReactNode
}) {
  return (
    <section id={id} className={`${styles.ticket} scroll-mt-28`}>
      <div className={styles.main}>
        {eyebrow && <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-extrabold">{eyebrow}</p>}
        <h2 className="tt-display max-w-2xl text-balance text-[2.5rem] leading-[1.08] sm:text-5xl lg:text-6xl lg:leading-[1.08]">{title}</h2>
        <p className="mt-4 max-w-lg text-base font-medium leading-7 text-background/85">{body}</p>
      </div>
      <div className={styles.stub}>{children}</div>
    </section>
  )
}
