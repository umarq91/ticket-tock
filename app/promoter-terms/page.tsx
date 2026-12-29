import {
  LegalDocumentPage,
} from "@/components/legal/LegalDocumentPage"
import {
  getLegalDocument,
  getLegalMetadata,
} from "@/lib/legal/getLegalDocument"

export const dynamic =
  "force-dynamic"

export function generateMetadata() {
  return getLegalMetadata(
    "promoterTerms",
  )
}

export default async function PromoterTermsPage() {
  const document =
    await getLegalDocument(
      "promoterTerms",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="promoterTerms"
    />
  )
}