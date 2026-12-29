import { Expandable } from "@/components/motion"

/** A short numbered "what happens next" list, folded away under a header. */
export function AuthSteps({ title, steps, defaultOpen = false }: { title: string, steps: string[], defaultOpen?: boolean }) {
  return (
    <Expandable
      defaultOpen={defaultOpen}
      className="mt-10 border-t border-line"
      summaryClassName="min-h-11"
      summary={<span className="tt-eyebrow">{title}</span>}
    >
      <ol className="grid gap-3 pb-2">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3 text-sm leading-6 text-muted">
            <span className="tt-mono grid h-6 w-6 shrink-0 place-items-center rounded-md border border-line text-[0.7rem] text-lime">
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
    </Expandable>
  )
}
