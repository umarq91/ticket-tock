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
    "refunds",
  )
}

export default async function RefundsPage() {
  const document =
    await getLegalDocument(
      "refunds",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="refunds"
    />
  )
}