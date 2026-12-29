// lib/deployment/environment.ts
//
// Which deployment is this: live ("production") or "staging"?
//
// The live Vercel project never sets DEPLOY_ENV, so every helper in this file
// returns its live answer there and live behaviour is unchanged. The staging
// Vercel project sets DEPLOY_ENV=staging, which turns on the staging
// safeguards: live Stripe keys are refused, emails only reach allowlisted
// addresses, titles and subjects are labelled [STAGING], and background jobs
// refuse to run unless the database is confirmed to be the staging one.
//
// next.config.ts repeats getStagingConfigurationProblems() as a build-time
// check (it can't import project files). Keep the two in sync.

export type DeployEnvironment =
  | "production"
  | "staging"

// Live site hostnames. Staging must never point its URLs at these.
export const LIVE_HOSTNAMES = [
  "tickettock.app",
  "www.tickettock.app",
] as const

const LIVE_STRIPE_KEY_PREFIXES = [
  "sk_live_",
  "rk_live_",
] as const

const TEST_STRIPE_KEY_PREFIXES = [
  "sk_test_",
  "rk_test_",
] as const

export function getDeployEnvironment(): DeployEnvironment {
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

export function isStagingDeployment() {
  return (
    getDeployEnvironment() ===
    "staging"
  )
}

export function isLiveStripeKey(
  key: string | undefined,
) {
  return LIVE_STRIPE_KEY_PREFIXES.some(
    prefix =>
      key?.startsWith(prefix) ??
      false,
  )
}

export function isTestStripeKey(
  key: string | undefined,
) {
  return TEST_STRIPE_KEY_PREFIXES.some(
    prefix =>
      key?.startsWith(prefix) ??
      false,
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

/**
 * Settings that would let a staging deployment reach live resources.
 * Returns an empty list on live, or when staging is configured safely.
 * Messages name the setting, never its value.
 */
export function getStagingConfigurationProblems(): string[] {
  if (!isStagingDeployment()) {
    return []
  }

  const problems: string[] = []

  if (
    isLiveStripeKey(
      process.env.STRIPE_SECRET_KEY,
    )
  ) {
    problems.push(
      "STRIPE_SECRET_KEY is a live Stripe key. Staging must use a sandbox key (sk_test_).",
    )
  }

  const databaseName =
    process.env.MONGODB_DB_NAME

  if (
    !databaseName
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
  ] as const) {
    const hostname =
      getHostname(
        process.env[name],
      )

    if (
      hostname &&
      (LIVE_HOSTNAMES as readonly string[]).includes(
        hostname,
      )
    ) {
      problems.push(
        `${name} points at the live site. Staging must use its own address.`,
      )
    }
  }

  return problems
}

/**
 * Throws when a live Stripe key is used on staging. Call this before
 * creating a Stripe client.
 */
export function assertStripeKeyAllowed(
  key: string | undefined,
) {
  if (
    isStagingDeployment() &&
    isLiveStripeKey(key)
  ) {
    throw new Error(
      "Refusing to use a live Stripe key on the staging deployment. Set STRIPE_SECRET_KEY to a sandbox key (sk_test_).",
    )
  }
}

/** Prefixes text with [STAGING] on staging; returns it unchanged on live. */
export function withStagingLabel(
  text: string,
) {
  return isStagingDeployment()
    ? `[STAGING] ${text}`
    : text
}

function getStagingEmailAllowlist() {
  return (
    process.env.STAGING_EMAIL_ALLOWLIST ??
    ""
  )
    .split(/[\s,;]+/)
    .map(entry =>
      entry
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean)
}

/**
 * Whether an email may be sent to this address.
 *
 * Always true on live. On staging, only addresses listed in
 * STAGING_EMAIL_ALLOWLIST (exact addresses, or whole domains written as
 * "@example.com") receive email; with no allowlist, staging sends none.
 */
export function isEmailDeliveryAllowed(
  address: string,
) {
  if (!isStagingDeployment()) {
    return true
  }

  const normalizedAddress =
    address
      .trim()
      .toLowerCase()

  return getStagingEmailAllowlist().some(
    entry =>
      entry.startsWith("@")
        ? normalizedAddress.endsWith(
          entry,
        )
        : normalizedAddress ===
          entry,
  )
}

/** Hides most of an address for logs, e.g. "da***@tickettock.app". */
export function maskEmailAddress(
  address: string,
) {
  const [
    localPart = "",
    domain = "",
  ] = address.split("@")

  return `${localPart.slice(0, 2)}***@${domain}`
}
