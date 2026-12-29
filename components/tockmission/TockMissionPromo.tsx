"use client"

// TockMission promotion on the website (build brief §1–5): Tock in the
// homepage's top-left with the glowing amber ticket, a slim "Earn 20%" pill
// that slides out from his mouth (every visit until tapped), the slim row under TockTrade, the panel, and
// the share block after a purchase or publishing. Amber is for TockMission
// only; the ring is the brand lime.

import Image from "next/image"
import Link from "next/link"
import { ChevronRight, Copy, Share2, Sparkles, X } from "lucide-react"
import { useTranslations } from "next-intl"
import {
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { createPortal } from "react-dom"

import { TOCKMISSION_ENABLED } from "@/lib/features"

const AMBER = "#FFB547"
const BUBBLE_DELAY_MS = 1500
// How long the pill stays out before sliding back into his mouth.
const BUBBLE_VISIBLE_MS = 10000

// ---- shared state: panel open, the person's code, bubble seen -------------

type CodeState =
  | { status: "idle" | "loading" | "none" }
  | { status: "ready"; code: string; shareUrl: string }

let panelOpen = false
let codeState: CodeState = { status: "idle" }
let bubbleSeenNow = false
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function markBubbleSeen() {
  bubbleSeenNow = true
  emit()
}

// Every time someone opens the site (Chad, 1 Dec); tapping it or Tock hides
// it until the next visit.
function readBubbleSeen() {
  return bubbleSeenNow
}

export function openTockMissionPanel() {
  panelOpen = true
  markBubbleSeen()
}

function closeTockMissionPanel() {
  panelOpen = false
  emit()
}

function loadCode() {
  if (codeState.status !== "idle") return
  codeState = { status: "loading" }
  emit()
  fetch("/api/tockmission", { headers: { Accept: "application/json" } })
    .then((response) => response.json().catch(() => null))
    .then((body: { ok?: boolean; data?: { code?: string; shareUrl?: string } } | null) => {
      codeState =
        body?.ok && body.data?.code && body.data.shareUrl
          ? { status: "ready", code: body.data.code, shareUrl: body.data.shareUrl }
          : { status: "none" }
      emit()
    })
    .catch(() => {
      // Offline: try again next time the panel opens.
      codeState = { status: "idle" }
      emit()
    })
}

function usePanelOpen() {
  return useSyncExternalStore(subscribe, () => panelOpen, () => false)
}

function useCode(enabled: boolean) {
  const state = useSyncExternalStore(subscribe, () => codeState, () => codeState)
  useEffect(() => {
    if (enabled) loadCode()
  }, [enabled])
  return state
}

// ---- the amber ticket --------------------------------------------------------

export function GlowingTicket({
  width = 24,
  height = 17,
  rotate = -14,
}: {
  width?: number
  height?: number
  rotate?: number
}) {
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox="0 0 26 18"
      className="tt-tm-glow shrink-0"
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      <path d="M2 2h22v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6z" fill={AMBER} />
      <line
        x1="17"
        y1="3.5"
        x2="17"
        y2="14.5"
        stroke="#1A1408"
        strokeWidth="1.2"
        strokeDasharray="1.6 1.6"
      />
    </svg>
  )
}

// ---- §1–2 Tock in the corner, with the first-visit bubble -------------------

export function TockMissionAvatar() {
  const t = useTranslations("TockMissionPromo")
  const bubbleSeen = useSyncExternalStore(subscribe, readBubbleSeen, () => true)
  // hidden → out (slides from his mouth) → tucked (slides back after a while)
  const [phase, setPhase] = useState<"hidden" | "out" | "tucked">("hidden")

  useEffect(() => {
    const show = window.setTimeout(() => setPhase("out"), BUBBLE_DELAY_MS)
    const hide = window.setTimeout(
      () => setPhase("tucked"),
      BUBBLE_DELAY_MS + BUBBLE_VISIBLE_MS,
    )
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [])

  if (!TOCKMISSION_ENABLED) return null

  const out = phase === "out" && !bubbleSeen

  return (
    <div className="relative z-30">
      <button
        type="button"
        aria-label={t("openLabel")}
        onClick={openTockMissionPanel}
        className="relative flex h-12 w-12 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFB547]"
      >
        <span
          className={`block h-[42px] w-[42px] overflow-hidden rounded-full border-2 border-[#C7FF1A] bg-[#060709] ${
            out ? "animate-[tock-speak_600ms_ease-out_1]" : ""
          }`}
        >
          <Image
            src="/tockmission/tock-head.png"
            alt=""
            width={84}
            height={84}
            className="h-full w-full object-cover"
          />
        </span>
        <span className="absolute -right-1 bottom-0">
          <GlowingTicket />
        </span>
      </button>

      {/* A slim pill that slides out from his mouth, to his right, stays a
          few seconds and slides back in, so it never covers the page. */}
      {phase !== "hidden" && !bubbleSeen && (
        <button
          type="button"
          onClick={openTockMissionPanel}
          tabIndex={out ? 0 : -1}
          aria-hidden={!out}
          className={`absolute left-[56px] top-[7px] flex h-[34px] items-center gap-1 whitespace-nowrap rounded-full bg-[#FFB547] pl-3.5 pr-2.5 text-[14px] font-black text-[#1A1206] shadow-[0_0_22px_rgba(255,181,71,0.55)] transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            out
              ? "translate-x-0 scale-100 opacity-100"
              : "pointer-events-none -translate-x-3 scale-90 opacity-0"
          }`}
        >
          <span
            aria-hidden="true"
            className="absolute -left-[4px] top-[12px] h-[10px] w-[10px] rotate-45 bg-[#FFB547]"
          />
          {t("bubble.pill")}
          <ChevronRight aria-hidden="true" className="h-4 w-4 text-[#1A1206]" strokeWidth={3} />
        </button>
      )}
    </div>
  )
}

// ---- §3 the slim row under TockTrade ----------------------------------------

export function TockMissionRow({ className = "" }: { className?: string }) {
  const t = useTranslations("TockMissionPromo")

  if (!TOCKMISSION_ENABLED) return null

  return (
    <button
      type="button"
      onClick={openTockMissionPanel}
      className={`group flex min-h-[52px] w-full items-center gap-3 rounded-[14px] border-[1.5px] border-[#FFB547] bg-[#160F04] px-4 py-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_0_28px_rgba(255,181,71,0.25)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFB547] ${className}`}
    >
      <GlowingTicket width={26} height={18} rotate={-10} />
      <span className="min-w-0 flex-1 text-[15px] font-semibold text-[#D2D3DC]">
        <strong className="font-black text-[#FFB547]">{t("row.title")}</strong>
        {" · "}
        {t("row.text")}
      </span>
      <ChevronRight
        aria-hidden="true"
        className="h-5 w-5 shrink-0 text-[#FFB547] transition-transform group-hover:translate-x-1"
        strokeWidth={2.6}
      />
    </button>
  )
}

// ---- code box with Copy, Share and Post to Stories --------------------------

export function TockMissionShareBox({
  code,
  shareUrl,
}: {
  code: string
  shareUrl: string
}) {
  const t = useTranslations("TockMissionPromo")
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // No clipboard access: the code is selectable.
    }
  }

  async function share() {
    const text = t("share.message", { link: shareUrl, code })
    if (navigator.share) {
      try {
        await navigator.share({ text, url: shareUrl })
      } catch {
        // Closed the share sheet.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Nothing more to do.
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-[#FFB547] bg-[#060709] p-3.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#D2D3DC]">
            {t("code.label")}
          </p>
          <p className="mt-1 select-all break-all text-[26px] font-black tracking-[0.06em] text-[#F2F2F5]">
            {code}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-[#FFB547]/55 px-3 text-sm font-extrabold text-[#FFB547]"
        >
          <Copy aria-hidden="true" className="h-4 w-4" />
          {t("code.copy")}
        </button>
      </div>

      <p
        role="status"
        className={`mt-2 h-4 text-center text-xs font-bold text-[#FFB547] transition-opacity ${copied ? "opacity-100" : "opacity-0"}`}
      >
        {copied ? t("code.copied") : ""}
      </p>

      <div className="mt-1 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void share()}
          className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#FFB547] px-4 text-[15px] font-black text-[#1A1408] hover:brightness-110"
        >
          <Share2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.6} />
          {t("buttons.share")}
        </button>
        <Link
          href={`/tockmission/story/${encodeURIComponent(code)}`}
          className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#FFB547] px-4 text-[15px] font-black text-[#FFB547] hover:bg-[#FFB547]/10"
        >
          <Sparkles aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2.4} />
          {t("buttons.stories")}
        </Link>
      </div>
    </div>
  )
}

// ---- §4 the panel --------------------------------------------------------

const STEPS = ["one", "two", "three"] as const

export function TockMissionPanel({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("TockMissionPromo")
  const open = usePanelOpen()
  const code = useCode(open && signedIn)
  const [dragY, setDragY] = useState(0)
  const [dragStart, setDragStart] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeTockMissionPanel()
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  if (!TOCKMISSION_ENABLED || !open) return null

  function endDrag() {
    if (dragY > 90) closeTockMissionPanel()
    setDragY(0)
    setDragStart(null)
  }

  // On top of the whole page, not inside the hero's layer.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tockmission-panel-title"
    >
      <button
        type="button"
        aria-label={t("panel.close")}
        onClick={closeTockMissionPanel}
        className="absolute inset-0 bg-[rgba(2,2,6,0.75)]"
      />

      <div
        className="relative max-h-[92svh] w-full max-w-[520px] overflow-y-auto rounded-t-[24px] border-t-2 border-[#FFB547] bg-[#121318] px-[22px] pb-[calc(22px+env(safe-area-inset-bottom))] text-[#F2F2F5] sm:rounded-[24px] sm:border-2"
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          transition: dragStart === null ? "transform 0.2s ease-out" : undefined,
        }}
      >
        {/* Grab handle: swipe down to close. */}
        <div
          className="flex cursor-grab touch-none justify-center pb-2 pt-2.5"
          onPointerDown={(event) => setDragStart(event.clientY)}
          onPointerMove={(event) => {
            if (dragStart !== null) setDragY(Math.max(0, event.clientY - dragStart))
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="h-[5px] w-11 rounded-full bg-[#3A3B44]" />
        </div>

        <button
          type="button"
          aria-label={t("panel.close")}
          onClick={closeTockMissionPanel}
          className="absolute right-3 top-3 hidden h-11 w-11 items-center justify-center rounded-full text-[#D2D3DC] hover:bg-white/5 sm:flex"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-4">
          <Image
            src="/tockmission/tock-full.png"
            alt=""
            width={220}
            height={208}
            className="h-[104px] w-[110px] shrink-0 rounded-[18px] border-[1.5px] border-[#FFB547] object-cover shadow-[0_0_24px_rgba(255,181,71,0.45)]"
          />
          <div className="min-w-0">
            <p className="text-xs font-extrabold tracking-[0.12em] text-[#FFB547]">
              TOCKMISSION
            </p>
            <h2
              id="tockmission-panel-title"
              className="mt-1 text-[36px] font-extrabold leading-[1.1] tracking-[-0.02em]"
            >
              {t("panel.headline")}
            </h2>
          </div>
        </div>

        {/* Required with every "20%": it is of net revenue. */}
        <p className="mt-4 text-[15px] leading-[22px] text-[#D2D3DC]">
          {t("panel.subline")}{" "}
          <strong className="font-black text-[#F2F2F5]">{t("panel.noCap")}</strong>
        </p>

        <ol className="my-[18px] space-y-2.5">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-center gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#FFB547] bg-[#1A1408] text-sm font-black text-[#FFB547]">
                {index + 1}
              </span>
              <span className="text-[15px] font-bold">{t(`panel.steps.${step}`)}</span>
            </li>
          ))}
        </ol>

        {!signedIn ? (
          <Link
            href="/signup?callbackUrl=%2Ftockmission"
            className="flex min-h-[50px] items-center justify-center rounded-full bg-[#FFB547] text-base font-black text-[#1A1408]"
          >
            {t("panel.signUp")}
          </Link>
        ) : code.status === "ready" ? (
          <>
            <TockMissionShareBox code={code.code} shareUrl={code.shareUrl} />
            <Link
              href="/tockmission"
              className="mt-2 flex min-h-11 items-center justify-center text-sm font-extrabold text-[#FFB547]"
            >
              {t("panel.myMission")}
            </Link>
          </>
        ) : (
          <p className="py-5 text-center text-sm text-[#D2D3DC]">
            {t("panel.loadingCode")}
          </p>
        )}

        <p className="mt-3.5 text-[11px] leading-4 text-[#9597A5]">{t("finePrint")}</p>
      </div>
    </div>,
    document.body,
  )
}

// ---- §5 after a purchase or publishing ------------------------------------

export function TockMissionPromoBlock({
  variant,
}: {
  variant: "afterPurchase" | "afterPublish"
}) {
  const t = useTranslations("TockMissionPromo")
  const code = useCode(TOCKMISSION_ENABLED)

  if (!TOCKMISSION_ENABLED || code.status !== "ready") return null

  return (
    <div className="mt-6 w-full rounded-[20px] border-[1.5px] border-[#FFB547] bg-[#121318] p-5 text-left text-[#F2F2F5]">
      <div className="flex items-center gap-2.5">
        <GlowingTicket width={26} height={18} />
        <span className="text-xs font-extrabold tracking-[0.12em] text-[#FFB547]">
          TOCKMISSION
        </span>
      </div>
      <p className="mt-2.5 text-[19px] font-black leading-[25px]">{t(`${variant}.title`)}</p>
      {/* Every "20%" comes with "net revenue" on the same screen. */}
      <p className="mt-1.5 text-sm leading-5 text-[#D2D3DC]">{t(`${variant}.note`)}</p>
      <div className="mt-3.5">
        <TockMissionShareBox code={code.code} shareUrl={code.shareUrl} />
      </div>
      <p className="mt-3 text-[11px] leading-4 text-[#9597A5]">{t("finePrint")}</p>
    </div>
  )
}
