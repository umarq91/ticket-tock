// A compact ticket silhouette replaces the square promotional artwork in the shell.
export function TicketTockWordmark() {
  return (
    <span className="inline-flex items-center gap-[0.28em] text-[20px] min-[430px]:text-[22px] font-black leading-none tracking-[-0.06em] text-white sm:text-[28px] xl:text-[32px]">
      Ticket-Tock
      <svg aria-hidden="true" viewBox="0 0 40 28" fill="none" className="h-[0.91em] w-[1.3em] text-lime">
        <path fill="currentColor" d="M3 0h34a3 3 0 0 1 3 3v6a5 5 0 0 0 0 10v6a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3v-6A5 5 0 0 0 0 9V3a3 3 0 0 1 3-3Z" />
        <g stroke="#08090b" strokeWidth="2.35" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="20" cy="14" r="9.5" />
          {/* The clock hand sweeps once when the logo link is hovered (parent has `group`). */}
          <path d="M20 8.5V14h4" className="origin-[20px_14px] transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:rotate-[360deg] motion-reduce:transition-none" />
        </g>
      </svg>
    </span>
  )
}
