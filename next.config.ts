// next.config.ts

import type {
  NextConfig,
} from "next"
import createNextIntlPlugin from "next-intl/plugin"

const withNextIntl =
  createNextIntlPlugin(
    "./i18n/request.ts",
  )

// ---------------------------------------------------------------------------
// Staging safety (DEPLOY_ENV=staging). The live project never sets DEPLOY_ENV,
// so nothing below changes live builds or responses.
//
// The build fails if staging is configured with live resources, so a bad
// setting becomes a failed deploy instead of a running site. These rules
// mirror getStagingConfigurationProblems() in lib/deployment/environment.ts
// (next.config.ts can't import project files); keep the two in sync.
// ---------------------------------------------------------------------------

const LIVE_HOSTNAMES = [
  "tickettock.app",
  "www.tickettock.app",
]

function getDeployEnvironment() {
  const value =
    process.env.DEPLOY_ENV
      ?.trim()
      .toLowerCase()

  if (
    !value ||
    value === "production"
  ) {
    return "production"
  }

  if (value === "staging") {
    return "staging"
  }

  throw new Error(
    `DEPLOY_ENV must be "staging" or "production" (or unset on live). Received "${process.env.DEPLOY_ENV}".`,
  )
}

function getHostname(
  value: string | undefined,
) {
  if (!value) {
    return null
  }

  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return null
  }
}

function assertStagingBuildIsSafe() {
  const problems: string[] = []

  const stripeKey =
    process.env.STRIPE_SECRET_KEY

  if (
    stripeKey?.startsWith("sk_live_") ||
    stripeKey?.startsWith("rk_live_")
  ) {
    problems.push(
      "STRIPE_SECRET_KEY is a live Stripe key. Staging must use a sandbox key (sk_test_).",
    )
  }

  if (
    !process.env.MONGODB_DB_NAME
      ?.toLowerCase()
      .includes("staging")
  ) {
    problems.push(
      'MONGODB_DB_NAME must contain "staging" on the staging deployment.',
    )
  }

  for (const name of [
    "APP_URL",
    "NEXT_PUBLIC_APP_URL",
    "AUTH_URL",
  ]) {
    const hostname =
      getHostname(
        process.env[name],
      )

    if (
      hostname &&
      LIVE_HOSTNAMES.includes(
        hostname,
      )
    ) {
      problems.push(
        `${name} points at the live site. Staging must use its own address.`,
      )
    }
  }

  if (problems.length > 0) {
    throw new Error(
      [
        "Staging build stopped: these settings would let staging reach live resources.",
        ...problems.map(
          problem => `- ${problem}`,
        ),
      ].join("\n"),
    )
  }
}

const isStaging =
  getDeployEnvironment() ===
  "staging"

if (isStaging) {
  assertStagingBuildIsSafe()
}

const appHostname =
  getHostname(
    process.env.APP_URL,
  )

const nextConfig: NextConfig = {
  // Development only: lets the site load through APP_URL's address when it
  // isn't localhost. Any ngrok link works without a restart: when the link is
  // blocked, pages show but no button or form does anything.
  allowedDevOrigins: [
    "*.ngrok-free.app",
    ...(appHostname
      ? [appHostname]
      : []),
  ],

  // The default event cover reads its font and logo from disk.
  outputFileTracingIncludes: {
    "/api/events/[slug]/cover": [
      "./assets/fonts/**/*",
      "./public/images/logo.png",
    ],
  },

  env: {
    NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED:
      process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED ?? "false",
    // TicketTock Market (lib/features.ts). Always on for the staging site,
    // which can only use Stripe test keys and the staging database. Off on
    // live until NEXT_PUBLIC_RESALE_ENABLED=true is set there.
    NEXT_PUBLIC_RESALE_ENABLED:
      isStaging
        ? "true"
        : process.env
          .NEXT_PUBLIC_RESALE_ENABLED ??
        "false",

    // TockTrade for tickets from other platforms (lib/features.ts). Always on
    // for staging; off on live until NEXT_PUBLIC_EXTERNAL_RESALE_ENABLED=true.
    NEXT_PUBLIC_EXTERNAL_RESALE_ENABLED:
      isStaging
        ? "true"
        : process.env
          .NEXT_PUBLIC_EXTERNAL_RESALE_ENABLED ??
        "false",

    // TockMission referral program (lib/features.ts). Always on for staging;
    // off on live until NEXT_PUBLIC_TOCKMISSION_ENABLED=true is set there.
    NEXT_PUBLIC_TOCKMISSION_ENABLED:
      isStaging
        ? "true"
        : process.env
          .NEXT_PUBLIC_TOCKMISSION_ENABLED ??
        "false",

    // Price-drop guarantee (lib/features.ts). Always on for staging; off on
    // live until NEXT_PUBLIC_PRICE_DROP_GUARANTEE_ENABLED=true is set there.
    NEXT_PUBLIC_PRICE_DROP_GUARANTEE_ENABLED:
      isStaging
        ? "true"
        : process.env
          .NEXT_PUBLIC_PRICE_DROP_GUARANTEE_ENABLED ??
        "false",
  },

  async headers() {
    if (!isStaging) {
      return []
    }

    return [
      {
        source: "/:path*",
        headers: [
          {
            // Keeps search engines from indexing anything on staging.
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive",
          },
          {
            // Lets the preview app and testers see which backend answered.
            key: "X-TicketTock-Environment",
            value: "staging",
          },
        ],
      },
    ]
  },
}

export default withNextIntl(
  nextConfig,
)
