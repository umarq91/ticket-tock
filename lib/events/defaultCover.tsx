// lib/events/defaultCover.tsx
//
// Events can be published without a cover image (Cantina build list item 4).
// Those events get a branded TicketTock cover with the event name, date and
// venue, drawn by /api/events/[slug]/cover. Pages and the app's public APIs
// use eventCoverUrl() so a missing cover never shows as an empty box.

import {
  readFile,
} from "node:fs/promises"
import path from "node:path"

import {
  ImageResponse,
} from "next/og"

export const DEFAULT_COVER_SIZE = {
  width: 1200,
  height: 750,
} as const

// Relative path of an event's default cover, for pages on this site.
export function defaultCoverPath(
  slug: string,
) {
  return `/api/events/${encodeURIComponent(slug)}/cover`
}

// The cover to show: the promoter's own image, or the branded default.
export function eventCoverUrl(
  event: {
    slug: string
    coverImage?: {
      url?: string | null
    } | null
  },
) {
  return (
    event.coverImage?.url ||
    defaultCoverPath(event.slug)
  )
}

// Absolute version, for the app and other clients outside this site.
export function absoluteEventCoverUrl(
  event: {
    slug: string
    coverImage?: {
      url?: string | null
    } | null
  },
) {
  if (event.coverImage?.url) {
    return event.coverImage.url
  }

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/+$/, "")

  return `${appUrl}${defaultCoverPath(event.slug)}`
}

let logoDataUrl:
  Promise<string> | null = null

let fontData:
  Promise<Buffer> | null = null

// Inter, the site's font (assets/fonts, SIL Open Font License).
function loadFont() {
  fontData ??=
    readFile(
      path.join(
        process.cwd(),
        "assets/fonts/Inter-ExtraBold.otf",
      ),
    )

  return fontData
}

function loadLogo() {
  logoDataUrl ??=
    readFile(
      path.join(
        process.cwd(),
        "public/images/logo.png",
      ),
    ).then(
      (data) =>
        `data:image/png;base64,${data.toString("base64")}`,
    )

  return logoDataUrl
}

export async function renderDefaultCover({
  title,
  dateLabel,
  venueName,
}: {
  title: string
  dateLabel: string
  venueName: string
}) {
  const [
    logo,
    font,
  ] = await Promise.all([
    loadLogo(),
    loadFont(),
  ])

  const titleSize =
    title.length > 60
      ? 64
      : title.length > 32
        ? 80
        : 100

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#0c0a1d",
          backgroundImage:
            "radial-gradient(circle at 12% 8%, rgba(180,107,255,0.55), transparent 42%), " +
            "radial-gradient(circle at 92% 18%, rgba(69,223,255,0.40), transparent 40%), " +
            "radial-gradient(circle at 80% 100%, rgba(255,101,216,0.45), transparent 45%), " +
            "radial-gradient(circle at 0% 100%, rgba(199,255,26,0.22), transparent 38%)",
          color: "#ffffff",
          fontFamily: "Inter",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
          }}
        >
          <img
            src={logo}
            width={84}
            height={84}
            alt=""
          />

          <div
            style={{
              display: "flex",
              fontSize: 40,
              fontWeight: 800,
              letterSpacing: -1,
            }}
          >
            Ticket-Tock
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: titleSize,
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: -3,
              maxWidth: 1050,
            }}
          >
            {title}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              marginTop: 36,
              fontSize: 36,
              fontWeight: 800,
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "10px 24px",
                borderRadius: 999,
                backgroundColor: "#c7ff1a",
                color: "#08090b",
              }}
            >
              {dateLabel}
            </div>

            <div
              style={{
                display: "flex",
                color: "#45dfff",
                maxWidth: 640,
              }}
            >
              {venueName}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...DEFAULT_COVER_SIZE,
      fonts: [
        {
          name: "Inter",
          data: font,
          weight: 800,
          style: "normal",
        },
      ],
      headers: {
        // Title or date edits show within an hour; the CDN keeps a copy.
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  )
}
