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
    "payouts",
  )
}

export default async function PayoutsPage() {
  const document =
    await getLegalDocument(
      "payouts",
    )

  return (
    <LegalDocumentPage
      document={document}
    />
  )
}