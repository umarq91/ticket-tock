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
    "privacy",
  )
}

export default async function PrivacyPage() {
  const document =
    await getLegalDocument(
      "privacy",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="privacy"
    />
  )
}