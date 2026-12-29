import {
  LegalDocumentPage,
} from "@/components/legal/LegalDocumentPage"
import {
  getLegalDocument,
  getLegalMetadata,
} from "@/lib/legal/getLegalDocument"

//Force

export const dynamic =
  "force-dynamic"

export function generateMetadata() {
  return getLegalMetadata(
    "cookies",
  )
}

export default async function CookiesPage() {
  const document =
    await getLegalDocument(
      "cookies",
    )

  return (
    <LegalDocumentPage
      document={document}
      documentKey="cookies"
    />
  )
}