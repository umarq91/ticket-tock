"use client"

import {
  Download,
  Share,
  X,
} from "lucide-react"
import {
  useEffect,
  useMemo,
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import {
  useHydrated,
} from "@/lib/client/useHydrated"

const DISMISSAL_DURATION =
  7 *
  24 *
  60 *
  60 *
  1000

const DISMISSAL_KEY =
  "tickettock-install-dismissed-at"

interface BeforeInstallPromptEvent extends Event {
  prompt:
    () => Promise<void>

  userChoice:
    Promise<{
      outcome:
        | "accepted"
        | "dismissed"

      platform:
        string
    }>
}

function isInstalled() {
  const standaloneDisplay =
    window.matchMedia(
      "(display-mode: standalone)",
    ).matches

  const iosStandalone =
    Boolean(
      (
        navigator as Navigator & {
          standalone?: boolean
        }
      ).standalone,
    )

  return (
    standaloneDisplay ||
    iosStandalone
  )
}

function wasRecentlyDismissed() {
  const storedValue =
    window.localStorage.getItem(
      DISMISSAL_KEY,
    )

  if (!storedValue) {
    return false
  }

  const dismissedAt =
    Number(
      storedValue,
    )

  return (
    Number.isFinite(
      dismissedAt,
    ) &&
    Date.now() -
      dismissedAt <
      DISMISSAL_DURATION
  )
}

type InstallPlatform =
  | "android"
  | "ios"

interface InstallEnvironment {
  // Mobile, not installed and not recently dismissed.
  eligible: boolean
  platform: InstallPlatform | null
}

// Browser-only checks, previously run in an effect on mount.
function detectInstallEnvironment(): InstallEnvironment {
  if (
    isInstalled() ||
    wasRecentlyDismissed()
  ) {
    return {
      eligible: false,
      platform: null,
    }
  }

  const mobileScreen =
    window.matchMedia(
      "(max-width: 767px)",
    ).matches

  if (!mobileScreen) {
    return {
      eligible: false,
      platform: null,
    }
  }

  const userAgent =
    navigator.userAgent

  return {
    eligible: true,
    platform:
      /iPhone|iPad|iPod/i.test(
        userAgent,
      )
        ? "ios"
        : /Android/i.test(
          userAgent,
        )
          ? "android"
          : null,
  }
}

export function InstallTicketTockBanner() {
  const t =
    useTranslations(
      "InstallTicketTockBanner",
    )

  const hydrated =
    useHydrated()

  // Detected once in the browser after hydration, like the old mount effect.
  const environment =
    useMemo(
      () =>
        hydrated
          ? detectInstallEnvironment()
          : null,
      [hydrated],
    )

  // Set when the browser fires beforeinstallprompt (Android).
  const [
    promptPlatform,
    setPromptPlatform,
  ] = useState<
    InstallPlatform | null
  >(null)

  const platform =
    promptPlatform ??
    environment?.platform ??
    null

  const [
    installPrompt,
    setInstallPrompt,
  ] = useState<
    BeforeInstallPromptEvent |
    null
  >(null)

  // null until an event or the user decides; until then the banner shows
  // straight away on iOS only, as before.
  const [
    visibilityOverride,
    setVisible,
  ] = useState<
    boolean | null
  >(null)

  const visible =
    visibilityOverride ??
    environment?.platform ===
      "ios"

  const eligible =
    environment?.eligible ??
    false

  const [
    iosInstructionsOpen,
    setIosInstructionsOpen,
  ] = useState(false)

  useEffect(
    () => {
      if (!eligible) {
        return
      }

      function handleInstallPrompt(
        event: Event,
      ) {
        event.preventDefault()

        setInstallPrompt(
          event as
            BeforeInstallPromptEvent,
        )

        setPromptPlatform(
          "android",
        )

        setVisible(
          true,
        )
      }

      function handleInstalled() {
        setVisible(
          false,
        )

        setInstallPrompt(
          null,
        )

        window.localStorage.removeItem(
          DISMISSAL_KEY,
        )
      }

      window.addEventListener(
        "beforeinstallprompt",
        handleInstallPrompt,
      )

      window.addEventListener(
        "appinstalled",
        handleInstalled,
      )

      return () => {
        window.removeEventListener(
          "beforeinstallprompt",
          handleInstallPrompt,
        )

        window.removeEventListener(
          "appinstalled",
          handleInstalled,
        )
      }
    },
    [eligible],
  )

  function dismiss() {
    window.localStorage.setItem(
      DISMISSAL_KEY,
      String(
        Date.now(),
      ),
    )

    setVisible(
      false,
    )

    setIosInstructionsOpen(
      false,
    )
  }

  async function install() {
    if (
      platform ===
      "ios"
    ) {
      setIosInstructionsOpen(
        true,
      )

      return
    }

    if (!installPrompt) {
      return
    }

    await installPrompt.prompt()

    const choice =
      await installPrompt.userChoice

    setInstallPrompt(
      null,
    )

    if (
      choice.outcome ===
      "accepted"
    ) {
      setVisible(
        false,
      )
    } else {
      dismiss()
    }
  }

  if (!visible) {
    return null
  }

  return (
    <>
      <aside className="relative z-[60] border-b border-[#c7ff1a]/20 bg-[#111316] px-4 py-3">
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#c7ff1a]/10 text-[#c7ff1a]">
            <Download className="h-5 w-5" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">
              {t(
                "title",
              )}
            </p>

            <p className="mt-0.5 text-xs leading-5 text-white/78">
              {t(
                "description",
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={
              install
            }
            disabled={
              platform ===
                "android" &&
              !installPrompt
            }
            className="shrink-0 rounded-full bg-[#c7ff1a] px-4 py-2 text-xs font-bold text-black disabled:opacity-50"
          >
            {t(
              "install",
            )}
          </button>

          <button
            type="button"
            onClick={
              dismiss
            }
            aria-label={t(
              "dismiss",
            )}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/75 transition hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {iosInstructionsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111316] p-6">
            <div className="flex items-start justify-between gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#c7ff1a]/10 text-[#c7ff1a]">
                <Share className="h-6 w-6" />
              </span>

              <button
                type="button"
                onClick={() =>
                  setIosInstructionsOpen(
                    false,
                  )
                }
                aria-label={t(
                  "closeInstructions",
                )}
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/75 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2
              id="ios-install-title"
              className="mt-5 text-xl font-bold text-white"
            >
              {t(
                "ios.title",
              )}
            </h2>

            <ol className="mt-5 space-y-4 text-sm leading-6 text-white/60">
              <li className="flex gap-3">
                <span className="font-bold text-[#c7ff1a]">
                  1.
                </span>

                {t(
                  "ios.share",
                )}
              </li>

              <li className="flex gap-3">
                <span className="font-bold text-[#c7ff1a]">
                  2.
                </span>

                {t(
                  "ios.add",
                )}
              </li>

              <li className="flex gap-3">
                <span className="font-bold text-[#c7ff1a]">
                  3.
                </span>

                {t(
                  "ios.confirm",
                )}
              </li>
            </ol>

            <button
              type="button"
              onClick={() =>
                setIosInstructionsOpen(
                  false,
                )
              }
              className="mt-6 h-11 w-full rounded-full bg-[#c7ff1a] text-sm font-bold text-black"
            >
              {t(
                "ios.done",
              )}
            </button>
          </div>
        </div>
      )}
    </>
  )
}