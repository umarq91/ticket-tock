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
    "copyright",
  )
}

export default async function CopyrightPage() {
  const document =
    await getLegalDocument(
      "copyright",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="copyright"
    />
  )
}