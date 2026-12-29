import { getTranslations } from "next-intl/server"

import { DetailsGroup, DetailsRow } from "@/components/ui/Page"
import { PRIMARY_TICKETING_ENABLED, RESALE_ENABLED } from "@/lib/features"

import { type SupportTicketRow, SupportTicketList } from "./SupportTicketList"

/**
 * Finished tickets and quick answers, closed until asked for. Resale answers
 * reuse the marketplace's own policy copy, so they always match the product.
 */
export async function SupportHelp({ closed = [] }: { closed?: SupportTicketRow[] }) {
  const [ui, mvp] = await Promise.all([
    getTranslations("UiAccount.support"),
    getTranslations("ResaleMvp"),
  ])

  const items: { question: string, answer: string[] }[] = [
    { question: ui("faqStatusesQ"), answer: [ui("faqStatusesA1"), ui("faqStatusesA2"), ui("faqStatusesA3")] },
    { question: ui("faqReplyQ"), answer: [ui("faqReplyA")] },
  ]

  if (!PRIMARY_TICKETING_ENABLED && RESALE_ENABLED) {
    items.unshift(
      { question: ui("faqHowQ"), answer: [mvp("reviewDescription"), mvp("transferDescription"), mvp("payoutDescription")] },
      { question: ui("faqSafeQ"), answer: [mvp("safetyDescription")] },
      { question: ui("faqProblemQ"), answer: [mvp("buyerOptionalConfirmation")] },
      { question: ui("faqPayoutQ"), answer: [mvp("sellerTransferReview")] },
    )
  }

  return (
    <DetailsGroup className="mt-12">
      {closed.length > 0 && (
        <DetailsRow title={ui("closedCount", { count: closed.length })}>
          <SupportTicketList tickets={closed} />
        </DetailsRow>
      )}
      {items.map(item => (
        <DetailsRow key={item.question} title={item.question}>
          <div className="grid max-w-3xl gap-2">
            {item.answer.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
        </DetailsRow>
      ))}
    </DetailsGroup>
  )
}
