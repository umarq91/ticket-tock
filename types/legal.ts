export const LEGAL_DOCUMENT_KEYS = [
  "terms",
  "privacy",
  "cookies",
  "refunds",
  "promoterTerms",
  "acceptableUse",
  "copyright",
  "payouts",
  "accessibility",
] as const

export type LegalDocumentKey =
  (typeof LEGAL_DOCUMENT_KEYS)[number]

export interface LegalSection {
  // Optional anchor, e.g. "tockmission" for /terms#tockmission.
  id?: string

  title: string

  paragraphs?: string[]

  bullets?: string[]

  important?: string
}

export interface LegalDocumentContent {
  title: string
  description: string
  eyebrow: string
  effectiveDate: string
  version: string
  sections: LegalSection[]
}