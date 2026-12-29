// lib/events/createEventSlug.ts

import {
  randomUUID,
} from "crypto"

export function createEventSlug(
  title: string,
) {
  const normalizedTitle =
    title
      .normalize("NFD")
      .replace(
        /[\u0300-\u036f]/g,
        "",
      )
      .toLowerCase()
      .trim()
      .replace(
        /[^a-z0-9]+/g,
        "-",
      )
      .replace(
        /^-+|-+$/g,
        "",
      )
      .slice(0, 80)

  const suffix =
    randomUUID()
      .replaceAll("-", "")
      .slice(0, 8)

  return `${
    normalizedTitle || "event"
  }-${suffix}`
}