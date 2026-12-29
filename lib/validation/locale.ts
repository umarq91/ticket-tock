import { z } from "zod"

import { currentLocale, supportedLocales } from "@/i18n/config"

// A language sent by the website or the mobile app.
export const localeSchema = z.preprocess(currentLocale, z.enum(supportedLocales))
