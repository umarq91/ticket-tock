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
    "terms",
  )
}

export default async function TermsPage() {
  const document =
    await getLegalDocument(
      "terms",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="terms"
    />
  )
}