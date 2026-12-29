// lib/tockmission/storyImage.tsx
//
// The 1080×1920 TockMission Stories picture (build brief §7): dark stage,
// Tock, "Earn 20% with TockMission", the person's code big, tickettock.app and
// "20% of TicketTock's net revenue. No cap."

import { readFile } from "node:fs/promises"
import path from "node:path"

import { ImageResponse } from "next/og"
import { createTranslator } from "next-intl"

import type { SupportedLocale } from "@/i18n/config"
import { dbConnect } from "@/lib/dbConnect"
import User from "@/models/User"

// Bump when the picture changes so phones and Vercel fetch the new one.
export const STORY_VERSION = "2"

export const STORY_SIZE = { width: 1080, height: 1920 } as const

const AMBER = "#FFB547"

let tockDataUrl: Promise<string> | null = null
let fontData: Promise<Buffer> | null = null

function loadTock() {
  tockDataUrl ??= readFile(
    path.join(process.cwd(), "public/tockmission/tock-full.png"),
  ).then((data) => `data:image/png;base64,${data.toString("base64")}`)
  return tockDataUrl
}

function loadFont() {
  fontData ??= readFile(path.join(process.cwd(), "assets/fonts/Inter-ExtraBold.otf"))
  return fontData
}

/** Only real codes get a picture. */
export async function referralCodeExists(code: string) {
  await dbConnect()
  return Boolean(await User.exists({ referralCode: code }))
}

export function storyDisplayHost() {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || "https://tickettock.app").host
  } catch {
    return "tickettock.app"
  }
}

export async function renderStoryImage(code: string, locale: SupportedLocale) {
  // The site's request config always picks the visitor's language, so load
  // the asked-for language's words directly.
  const [messages, tock, font] = await Promise.all([
    import(`../../messages/${locale}.json`).then((module) => module.default),
    loadTock(),
    loadFont(),
  ])
  const t = createTranslator({ locale, messages, namespace: "TockMissionPromo" })

  // One line whatever the letters: TOCK- plus 4, 5 or 6 characters.
  const codeSize = code.length <= 9 ? 112 : code.length === 10 ? 100 : 90

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "120px 80px 110px",
          backgroundColor: "#060709",
          backgroundImage:
            "radial-gradient(circle at 50% 30%, rgba(255,181,71,0.28), transparent 45%), " +
            "radial-gradient(circle at 10% 100%, rgba(199,255,26,0.14), transparent 40%), " +
            "radial-gradient(circle at 100% 0%, rgba(255,101,216,0.14), transparent 38%)",
          color: "#F2F2F5",
          fontFamily: "Inter",
        }}
      >
        <div style={{ display: "flex", fontSize: 44, letterSpacing: 8, color: AMBER }}>
          TOCKMISSION
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img> */}
        <img
          src={tock}
          width={640}
          height={605}
          alt=""
          style={{
            borderRadius: 48,
            border: `5px solid ${AMBER}`,
            boxShadow: "0 0 80px rgba(255,181,71,0.55)",
            objectFit: "cover",
          }}
        />

        <div
          style={{
            display: "flex",
            textAlign: "center",
            fontSize: 104,
            lineHeight: 1.04,
            letterSpacing: -3,
            maxWidth: 920,
            justifyContent: "center",
          }}
        >
          {t("story.headline")}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "34px 48px",
            maxWidth: 940,
            borderRadius: 36,
            border: `5px dashed ${AMBER}`,
            backgroundColor: "#0B0C0F",
          }}
        >
          <div style={{ display: "flex", fontSize: 34, letterSpacing: 4, color: "#D2D3DC" }}>
            {t("story.codeLabel")}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: codeSize,
              letterSpacing: 4,
              marginTop: 6,
              whiteSpace: "nowrap",
            }}
          >
            {code}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 58, color: "#C7FF1A" }}>
            {storyDisplayHost()}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 18,
              fontSize: 36,
              color: "#D2D3DC",
              textAlign: "center",
            }}
          >
            {t("story.footer")}
          </div>
        </div>
      </div>
    ),
    {
      ...STORY_SIZE,
      fonts: [{ name: "Inter", data: await font, weight: 800, style: "normal" }],
      headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" },
    },
  )
}
