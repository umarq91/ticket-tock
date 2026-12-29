// What a buyer may want to know before paying: how it works and the questions
// people ask, closed until asked for.
// Every claim here mirrors lib/commerce/otherAppCutoffs.ts,
// lib/commerce/externalResale.ts and lib/commerce/externalClaimWindows.ts.

import { getTranslations } from "next-intl/server"
import { DetailsGroup, DetailsRow } from "@/components/ui/Page"

const STEPS = ["buy", "transfer", "protect"] as const
const QUESTIONS = ["price", "delivery", "hold", "date", "cutoff", "problem", "direct", "sell"] as const

export async function MarketDetails({ className = "" }: { className?: string }) {
  const [steps, faq] = await Promise.all([getTranslations("UiDiscovery.steps"), getTranslations("UiDiscovery.faq")])
  return (
    <DetailsGroup className={className}>
      <DetailsRow title={steps("title")}>
        <ol className="grid gap-x-8 gap-y-6 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
          {STEPS.map((key, index) => (
            <li key={key}>
              <p className="flex items-baseline gap-2 font-bold text-white">
                <span className="tt-mono text-sm text-lime">{index + 1}</span>{steps(`${key}.title`)}
              </p>
              <p className="mt-1">{steps(`${key}.body`)}</p>
            </li>
          ))}
        </ol>
      </DetailsRow>
      <DetailsRow title={faq("title")}>
        <dl className="grid gap-x-8 gap-y-6 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
          {QUESTIONS.map(key => (
            <div key={key}>
              <dt className="font-bold text-white">{faq(`${key}.q`)}</dt>
              <dd className="mt-1">{faq(`${key}.a`)}</dd>
            </div>
          ))}
        </dl>
      </DetailsRow>
    </DetailsGroup>
  )
}
