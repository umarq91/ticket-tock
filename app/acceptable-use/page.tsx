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
    "acceptableUse",
  )
}

export default async function AcceptableUsePage() {
  const document =
    await getLegalDocument(
      "acceptableUse",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="acceptableUse"
    />
  )
}