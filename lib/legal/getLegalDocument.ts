import type {
  Metadata,
} from "next"
import {
  getTranslations,
} from "next-intl/server"

import type {
  LegalDocumentContent,
  LegalDocumentKey,
} from "@/types/legal"

export async function getLegalDocument(
  documentKey: LegalDocumentKey,
): Promise<LegalDocumentContent> {
  const t =
    await getTranslations(
      "LegalDocuments",
    )

  return t.raw(
    documentKey,
  ) as LegalDocumentContent
}

export async function getLegalMetadata(
  documentKey: LegalDocumentKey,
): Promise<Metadata> {
  const document =
    await getLegalDocument(
      documentKey,
    )

  return {
    title: document.title,

    description:
      document.description,

    alternates: {
      canonical:
        getLegalDocumentPath(
          documentKey,
        ),
    },
  }
}

export function getLegalDocumentPath(
  documentKey: LegalDocumentKey,
) {
  const paths: Record<
    LegalDocumentKey,
    string
  > = {
    terms: "/terms",
    privacy: "/privacy",
    cookies: "/cookies",
    refunds: "/refunds",

    promoterTerms:
      "/promoter-terms",

    acceptableUse:
      "/acceptable-use",

    copyright:
      "/copyright",

    payouts:
      "/payouts",

    accessibility:
      "/accessibility",
  }

  return paths[documentKey]
}