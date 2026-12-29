// types/event-content.ts

export interface EventTranslation {
  title: string

  shortDescription:
    | string
    | null

  description: string

  translationSource:
    | "provider"
    | "manual"
    | "machine"

  translationStatus:
    | "original"
    | "ready"
    | "pending"
    | "failed"

  updatedAt: Date
}

export interface LocalizedEventContent {
  es?: EventTranslation
  en?: EventTranslation
  pt?: EventTranslation
}