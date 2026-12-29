"use client"

// components/events/ShareEventBox.tsx
//
// Shown to a promoter once their event is live: the event's public link,
// with Copy link, Share (the phone's share sheet: WhatsApp, Instagram,
// Messages…) and WhatsApp buttons, so sharing takes one tap.

import {
  Check,
  Copy,
  MessageCircle,
  Share2,
} from "lucide-react"
import {
  useState,
  useSyncExternalStore,
} from "react"
import {
  useTranslations,
} from "next-intl"

// Origin and share support never change while the page is open.
function subscribeNever() {
  return () => {}
}

export function ShareEventBox({
  slug,
  title,
}: {
  slug: string
  title: string
}) {
  const t =
    useTranslations("ShareEvent")

  const path =
    `/events/${slug}`

  // The link of whichever site this is (live or test site). Read in the
  // browser only; the server renders the short path first.
  const origin =
    useSyncExternalStore(
      subscribeNever,
      () => window.location.origin,
      () => "",
    )

  const url =
    `${origin}${path}`

  // The phone's share sheet, where the browser offers one.
  const canShare =
    useSyncExternalStore(
      subscribeNever,
      () =>
        typeof navigator.share ===
        "function",
      () => false,
    )

  const [
    copied,
    setCopied,
  ] = useState(false)

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(
        () => setCopied(false),
        2500,
      )
    } catch {
      // Clipboard blocked: the link is still visible to copy by hand.
    }
  }

  async function shareLink() {
    try {
      await navigator.share({
        title,
        text: t("message", { title }),
        url,
      })
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  const whatsappUrl =
    `https://wa.me/?text=${encodeURIComponent(
      `${t("message", { title })} ${url}`,
    )}`

  return (
    <div className="relative mt-5 rounded-2xl border border-white/10 bg-black/40 p-4">
      <p className="text-xs font-black uppercase tracking-[0.18em] text-[#c7ff1a]">
        {t("label")}
      </p>

      <p className="mt-2 break-all rounded-xl bg-white/5 px-3 py-2.5 font-mono text-sm text-white">
        {url}
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#45dfff]/60 px-4 text-sm font-black text-[#45dfff] transition hover:border-[#45dfff]"
        >
          {copied ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? t("copied") : t("copy")}
        </button>

        {canShare && (
          <button
            type="button"
            onClick={shareLink}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#ff65d8]/60 px-4 text-sm font-black text-[#ff65d8] transition hover:border-[#ff65d8]"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {t("share")}
          </button>
        )}

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#25d366]/60 px-4 text-sm font-black text-[#25d366] transition hover:border-[#25d366]"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          {t("whatsapp")}
        </a>
      </div>
    </div>
  )
}
