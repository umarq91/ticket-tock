"use client"

// Buttons under the Stories picture: share the picture itself (phones offer
// Instagram Stories in the share sheet), download it, and copy the link for
// the Stories link sticker.

import { Copy, Download, Share2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState, useSyncExternalStore } from "react"

import { Magnetic } from "@/components/motion"

// Phones save pictures from the share sheet ("Save Image"); a plain download
// only opens a file page there.
function isPhone() {
  return /iphone|ipad|ipod|android/i.test(navigator.userAgent)
}

function noSubscribe() {
  return () => {}
}

export function TockMissionStoryActions({
  imageUrl,
  code,
  link,
}: {
  imageUrl: string
  code: string
  link: string
}) {
  const t = useTranslations("TockMissionPromo")
  const [notice, setNotice] = useState("")
  const phone = useSyncExternalStore(noSubscribe, isPhone, () => false)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(""), 2500)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function sharePicture() {
    const text = t("share.message", { link, code })
    try {
      const blob = await (await fetch(imageUrl)).blob()
      const file = new File([blob], `tockmission-${code}.png`, { type: "image/png" })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text })
        return
      }
      if (navigator.share) {
        await navigator.share({ text, url: link })
        return
      }
      await navigator.clipboard.writeText(text)
      setNotice(t("story.linkCopied"))
    } catch {
      // Closed the share sheet, or sharing isn't available.
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setNotice(t("story.linkCopied"))
    } catch {
      // The link is selectable below.
    }
  }

  return (
    <div className="mt-5 w-full">
      <Magnetic className="w-full" max={6}>
        <button
          type="button"
          onClick={() => void sharePicture()}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#FFB547] text-[15px] font-black text-[#1A1408]"
        >
          <Share2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.6} />
          {t("story.share")}
        </button>
      </Magnetic>

      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        {phone ? (
          <button
            type="button"
            onClick={() => void sharePicture()}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#FFB547] text-sm font-black text-[#FFB547]"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {t("story.saveToPhotos")}
          </button>
        ) : (
          <a
            href={imageUrl}
            download={`tockmission-${code}.png`}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#FFB547] text-sm font-black text-[#FFB547]"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {t("story.download")}
          </a>
        )}
        <button
          type="button"
          onClick={() => void copyLink()}
          className="flex min-h-[50px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#FFB547] text-sm font-black text-[#FFB547]"
        >
          <Copy aria-hidden="true" className="h-4 w-4" />
          {t("story.copyLink")}
        </button>
      </div>

      <p className="mt-4 text-center text-sm leading-5 text-[#D2D3DC]">{t("story.stickerHint")}</p>
      <p className="mt-1 select-all break-all text-center text-sm font-bold text-[#C7FF1A]">{link}</p>

      <p role="status" key={notice} className="tt-handoff mt-2 h-4 text-center text-xs font-bold text-[#FFB547]">
        {notice}
      </p>
    </div>
  )
}
