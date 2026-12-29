// lib/notifications/subjects/index.ts
//
// The records that notify people. For each: `describe` reads one record and
// lists the notifications it calls for now (none when it is gone), and
// `active` lists the ids the scheduled job should check.
import "server-only"

import type { DesiredNotification } from "@/lib/notifications/plan"
import { platformSubjects } from "@/lib/notifications/subjects/platform"
import { resaleSubjects } from "@/lib/notifications/subjects/resale"

export interface Subject {
  describe(id: string, now: Date): Promise<DesiredNotification[]>
  active(now: Date, limit: number): Promise<string[]>
}

export const SUBJECTS = { ...resaleSubjects, ...platformSubjects }

export type SubjectKind = keyof typeof SUBJECTS
