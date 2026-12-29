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
    "accessibility",
  )
}

export default async function AccessibilityPage() {
  const document =
    await getLegalDocument(
      "accessibility",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="accessibility"
    />
  )
}