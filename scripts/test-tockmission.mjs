// scripts/test-tockmission.mjs
//
// Tests for TockMission (the referral program): the earnings formula,
// refunds/chargebacks, balances and clawbacks, withdrawals and the US$20
// minimum, referral codes and attribution rules, and the on/off switch.
// Run: npm run test:tockmission
//
// Same approach as test-staging-safety.mjs: Node's built-in test runner and
// the project's own TypeScript package. The pure TockMission files are
// compiled to a temporary folder and loaded directly. No network access,
// database or credentials are needed.

import assert from "node:assert/strict"
import fs from "node:fs"
import Module, { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, describe, test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
)

const outputDir = fs.mkdtempSync(
  path.join(os.tmpdir(), "tockmission-"),
)

// Output names keep the files' own names so their relative imports
// ("./config") resolve inside the temporary folder.
const sources = {
  config: "lib/referrals/config.ts",
  calculateReferralEarning: "lib/referrals/calculateReferralEarning.ts",
  balance: "lib/referrals/balance.ts",
  referralCodes: "lib/referrals/referralCodes.ts",
  features: "lib/features.ts",
  nextConfig: "next.config.ts",
  environment: "lib/deployment/environment.ts",
}

for (const [name, file] of Object.entries(sources)) {
  const { outputText } = ts.transpileModule(
    fs.readFileSync(path.join(projectRoot, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    },
  )

  fs.writeFileSync(path.join(outputDir, `${name}.js`), outputText)
}

after(() => {
  fs.rmSync(outputDir, { recursive: true, force: true })
})

const originalResolve = Module._resolveFilename
Module._resolveFilename = function resolve(request, ...rest) {
  if (
    request === "./lib/deployment/environment" ||
    request === "@/lib/deployment/environment"
  ) {
    return path.join(outputDir, "environment.js")
  }

  return originalResolve.call(this, request, ...rest)
}

const originalLoad = Module._load
Module._load = function load(request, ...rest) {
  if (request === "server-only") {
    return {}
  }

  if (request === "next-intl/plugin") {
    return { __esModule: true, default: () => config => config }
  }

  return originalLoad.call(this, request, ...rest)
}

function load(name) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(outputDir)) {
      delete require.cache[key]
    }
  }

  return require(path.join(outputDir, `${name}.js`))
}

const { TOCKMISSION_CONFIG, getServiceFeeTaxForReferral } = load("config")
const {
  calculateReferralEarning,
  getRefundedFraction,
  getTargetReversedAmount,
  ReferralCalculationError,
} = load("calculateReferralEarning")
const {
  deriveEarningStatus,
  getNet,
  getUnsettled,
  planWithdrawal,
  summarizeBalance,
  WithdrawalError,
} = load("balance")
const {
  buildReferralLink,
  checkAttribution,
  generateReferralCode,
  getCodeLengthForAttempt,
  getInboxIdentity,
  normalizeReferralCode,
} = load("referralCodes")

const config = TOCKMISSION_CONFIG
const MIN = config.minimumWithdrawalUsdCents

// A CLP order: 25,000 tickets + 2,750 service fee (11%), charged 27,750.
// Stripe settled it as US$30.00 gross (3000 cents), fee US$1.20.
const CLP_ORDER = {
  currency: "CLP",
  total: 27750,
  customerServiceFee: 2750,
  taxTotal: 0,
}
const CLP_PAYMENT = {
  amountCaptured: 27750,
  stripeFee: 120,
  stripeNet: 2880,
}

function earning(overrides = {}) {
  return {
    amount: 1000,
    reversedAmount: 0,
    paidAmount: 0,
    clawbackRecovered: 0,
    released: true,
    heldByAdmin: false,
    ...overrides,
  }
}

// ---- settings ---------------------------------------------------------------

describe("settings", () => {
  test("rates, hold and minimum are the agreed values", () => {
    assert.equal(config.referralRateBps, 2000)
    assert.equal(config.partnerShareRateBps, 1500)
    assert.equal(config.holdDays, 7)
    assert.equal(config.minimumWithdrawalUsdCents, 2000)
    assert.equal(config.settlementCurrency, "USD")
    assert.deepEqual(
      [...config.deductionOrder],
      ["processing_fee", "tax", "partner_share"],
    )
  })

  test("IVA hook stays at 0 until the rule is decided", () => {
    assert.equal(getServiceFeeTaxForReferral(CLP_ORDER), 0)
  })
})

// ---- earnings formula -------------------------------------------------------

describe("earnings formula", () => {
  test("CLP order: converts with Stripe's own rate, then 85% x 20%", () => {
    const result = calculateReferralEarning({
      order: CLP_ORDER,
      payment: CLP_PAYMENT,
      config,
    })

    // 2,750 of 27,750 charged = 297 of 3,000 settled cents (floored).
    assert.equal(result.grossSettlement, 3000)
    assert.equal(result.serviceFeeSettlement, 297)
    // The promoter pays processing today, so nothing is deducted for it.
    assert.equal(result.processingFeeDeducted, 0)
    assert.equal(result.tax, 0)
    assert.equal(result.netFee, 297)
    assert.equal(result.partnerShare, 44) // floor(297 x 15%)
    assert.equal(result.base, 253)
    assert.equal(result.amount, 50) // floor(253 x 20%)
    assert.equal(result.settlementCurrency, "USD")
    assert.equal(result.configVersion, config.version)
  })

  test("USD order with no conversion", () => {
    const result = calculateReferralEarning({
      order: { currency: "USD", total: 11100, customerServiceFee: 1100, taxTotal: 0 },
      payment: { amountCaptured: 11100, stripeFee: 352, stripeNet: 10748 },
      config,
    })

    assert.equal(result.conversionRate, 1)
    assert.equal(result.serviceFeeSettlement, 1100)
    assert.equal(result.partnerShare, 165)
    assert.equal(result.amount, 187) // floor(935 x 20%)
  })

  test("if Ticket-Tock pays processing, the Stripe fee comes off first", () => {
    const result = calculateReferralEarning({
      order: { currency: "USD", total: 11100, customerServiceFee: 1100, taxTotal: 0 },
      payment: { amountCaptured: 11100, stripeFee: 352, stripeNet: 10748 },
      config: { ...config, processingFeePaidBy: "platform" },
    })

    assert.equal(result.processingFeeDeducted, 352)
    assert.equal(result.netFee, 748)
    assert.equal(result.partnerShare, 112)
    assert.equal(result.amount, 127) // floor(636 x 20%)
  })

  test("deductions never push the earning below zero", () => {
    const result = calculateReferralEarning({
      order: { currency: "USD", total: 1100, customerServiceFee: 100, taxTotal: 0 },
      payment: { amountCaptured: 1100, stripeFee: 500, stripeNet: 600 },
      config: { ...config, processingFeePaidBy: "platform" },
    })

    assert.equal(result.netFee, 0)
    assert.equal(result.amount, 0)
  })

  test("free orders and bad amounts are refused", () => {
    assert.throws(
      () => calculateReferralEarning({
        order: CLP_ORDER,
        payment: { ...CLP_PAYMENT, amountCaptured: 0 },
        config,
      }),
      ReferralCalculationError,
    )

    assert.throws(
      () => calculateReferralEarning({
        order: { ...CLP_ORDER, customerServiceFee: -1 },
        payment: CLP_PAYMENT,
        config,
      }),
      /invalid_service_fee/,
    )

    assert.throws(
      () => calculateReferralEarning({
        order: CLP_ORDER,
        payment: { ...CLP_PAYMENT, stripeFee: 1.5 },
        config,
      }),
      /invalid_stripe_fee/,
    )
  })
})

// ---- refunds and chargebacks ------------------------------------------------

describe("refunds and chargebacks", () => {
  const paidOrder = {
    subtotal: 25000,
    taxTotal: 0,
    refundedAmount: 0,
    disputedAmount: 0,
    status: "paid",
  }

  test("no refund: nothing reversed", () => {
    assert.equal(getRefundedFraction(paidOrder), 0)
    assert.equal(
      getTargetReversedAmount({ amount: 50, order: paidOrder, manuallyReversed: false }),
      0,
    )
  })

  test("partial refund reverses the same share, rounded up", () => {
    const order = { ...paidOrder, refundedAmount: 10000 }

    assert.equal(getRefundedFraction(order), 0.4)
    assert.equal(
      getTargetReversedAmount({ amount: 50, order, manuallyReversed: false }),
      20,
    )
    assert.equal(
      getTargetReversedAmount({ amount: 51, order, manuallyReversed: false }),
      21, // ceil(20.4)
    )
  })

  test("full refund (or a refund of fees too) reverses everything", () => {
    assert.equal(getRefundedFraction({ ...paidOrder, status: "refunded" }), 1)
    assert.equal(getRefundedFraction({ ...paidOrder, refundedAmount: 27750 }), 1)
    assert.equal(
      getTargetReversedAmount({
        amount: 50,
        order: { ...paidOrder, refundedAmount: 27750 },
        manuallyReversed: false,
      }),
      50,
    )
  })

  test("an open chargeback reverses everything", () => {
    assert.equal(
      getTargetReversedAmount({
        amount: 50,
        order: { ...paidOrder, disputedAmount: 27750 },
        manuallyReversed: false,
      }),
      50,
    )
    assert.equal(
      getTargetReversedAmount({
        amount: 50,
        order: { ...paidOrder, status: "disputed" },
        manuallyReversed: false,
      }),
      50,
    )
  })

  test("a won dispute brings it back, minus any refund", () => {
    assert.equal(
      getTargetReversedAmount({ amount: 50, order: paidOrder, manuallyReversed: false }),
      0,
    )
    assert.equal(
      getTargetReversedAmount({
        amount: 50,
        order: { ...paidOrder, refundedAmount: 5000 },
        manuallyReversed: false,
      }),
      10,
    )
  })

  test("an admin reversal stays reversed", () => {
    assert.equal(
      getTargetReversedAmount({ amount: 50, order: paidOrder, manuallyReversed: true }),
      50,
    )
  })
})

// ---- balances, statuses and clawbacks --------------------------------------

describe("balances and clawbacks", () => {
  test("statuses follow the money", () => {
    assert.equal(deriveEarningStatus(earning({ released: false })), "pending")
    assert.equal(deriveEarningStatus(earning()), "available")
    assert.equal(deriveEarningStatus(earning({ paidAmount: 1000 })), "paid")
    assert.equal(deriveEarningStatus(earning({ reversedAmount: 1000 })), "reversed")
    assert.equal(
      deriveEarningStatus(earning({ released: false, reversedAmount: 1000 })),
      "reversed",
    )
  })

  test("pending and admin-held earnings can't be withdrawn", () => {
    const balance = summarizeBalance(
      [
        earning({ released: false, amount: 3000 }),
        earning({ heldByAdmin: true, amount: 3000 }),
        earning({ amount: 1500 }),
      ],
      MIN,
    )

    assert.equal(balance.pending, 3000)
    assert.equal(balance.onHold, 3000)
    assert.equal(balance.available, 1500)
    assert.equal(balance.withdrawable, 1500)
    assert.equal(balance.canWithdraw, false)
  })

  test("reversed after payout: owed, then taken from the next withdrawal", () => {
    const earnings = [
      // Paid US$10, then fully reversed: US$10 owed.
      earning({ amount: 1000, paidAmount: 1000, reversedAmount: 1000 }),
      // US$35 newly available.
      earning({ amount: 3500 }),
    ]

    assert.equal(getNet(earnings[0]), 0)
    assert.equal(getUnsettled(earnings[0]), -1000)

    const balance = summarizeBalance(earnings, MIN)
    assert.equal(balance.owed, 1000)
    assert.equal(balance.available, 3500)
    assert.equal(balance.withdrawable, 2500)
    assert.equal(balance.canWithdraw, true)

    const plan = planWithdrawal(earnings, MIN)
    assert.equal(plan.amount, 2500)
    assert.equal(plan.clawbackRecovered, 1000)
    assert.deepEqual(plan.allocations, [
      { earningIndex: 0, paidIncrease: 0, clawbackIncrease: 1000 },
      { earningIndex: 1, paidIncrease: 3500, clawbackIncrease: 0 },
    ])

    // After the withdrawal everything is settled.
    const settled = [
      { ...earnings[0], clawbackRecovered: 1000 },
      { ...earnings[1], paidAmount: 3500 },
    ]
    const after = summarizeBalance(settled, MIN)
    assert.equal(after.owed, 0)
    assert.equal(after.withdrawable, 0)
    assert.equal(after.paid, 3500)
  })

  test("the referrer is never charged: what's owed can't go below zero", () => {
    const balance = summarizeBalance(
      [earning({ amount: 1000, paidAmount: 1000, reversedAmount: 1000 })],
      MIN,
    )

    assert.equal(balance.owed, 1000)
    assert.equal(balance.withdrawable, 0)
    assert.equal(balance.canWithdraw, false)
  })
})

// ---- US$20 minimum ----------------------------------------------------------

describe("US$20 minimum", () => {
  test("US$19.99 is refused, US$20.00 is allowed", () => {
    assert.throws(
      () => planWithdrawal([earning({ amount: 1999 })], MIN),
      error => error instanceof WithdrawalError && error.code === "below_minimum",
    )

    const plan = planWithdrawal([earning({ amount: 2000 })], MIN)
    assert.equal(plan.amount, 2000)
    assert.equal(summarizeBalance([earning({ amount: 2000 })], MIN).canWithdraw, true)
  })

  test("an amount owed counts against the minimum", () => {
    assert.throws(
      () => planWithdrawal(
        [
          earning({ amount: 2500 }),
          earning({ amount: 1000, paidAmount: 1000, reversedAmount: 1000 }),
        ],
        MIN,
      ),
      /below_minimum/,
    )
  })
})

// ---- referral codes ---------------------------------------------------------

describe("referral codes", () => {
  test("codes look like TOCK-XXXX with no look-alike characters", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateReferralCode()
      assert.match(code, /^TOCK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/)
    }
  })

  test("codes get longer after repeated clashes", () => {
    assert.equal(getCodeLengthForAttempt(0), 4)
    assert.equal(getCodeLengthForAttempt(5), 5)
    assert.equal(getCodeLengthForAttempt(10), 6)
    assert.match(generateReferralCode(6), /^TOCK-.{6}$/)
  })

  test("typed codes are forgiving", () => {
    assert.equal(normalizeReferralCode("TOCK-7F3K"), "TOCK-7F3K")
    assert.equal(normalizeReferralCode(" tock 7f3k "), "TOCK-7F3K")
    assert.equal(normalizeReferralCode("tock7f3k"), "TOCK-7F3K")
    assert.equal(normalizeReferralCode("7F3K"), "TOCK-7F3K")
    assert.equal(normalizeReferralCode("TOCK-0O1I"), null) // excluded characters
    assert.equal(normalizeReferralCode("TOCK-7F"), null)
    assert.equal(normalizeReferralCode(""), null)
    assert.equal(normalizeReferralCode(42), null)
  })

  test("links use /r/ and encode the code", () => {
    assert.equal(
      buildReferralLink("https://tickettock.app/", "TOCK-7F3K"),
      "https://tickettock.app/r/TOCK-7F3K",
    )
  })
})

// ---- attribution rules ------------------------------------------------------

describe("attribution rules", () => {
  const user = { id: "u-new", email: "friend@example.com", referredByUserId: null }
  const referrer = { id: "u-ref", email: "chad@example.com", accountStatus: "active" }

  test("a normal referral is accepted", () => {
    assert.equal(checkAttribution({ user, referrer, referrerAncestors: [] }), null)
  })

  test("unknown code", () => {
    assert.equal(
      checkAttribution({ user, referrer: null, referrerAncestors: [] }),
      "code_not_found",
    )
  })

  test("self-referral: same account", () => {
    assert.equal(
      checkAttribution({ user: { ...user, id: "u-ref" }, referrer, referrerAncestors: [] }),
      "self_referral",
    )
  })

  test("self-referral: same Gmail inbox (dots, +tags, googlemail)", () => {
    assert.equal(getInboxIdentity("Chad.Misippo+seller@Gmail.com"), "chadmisippo@gmail.com")
    assert.equal(getInboxIdentity("chadmisippo@googlemail.com"), "chadmisippo@gmail.com")
    assert.equal(getInboxIdentity("chad+x@tickettock.app"), "chad@tickettock.app")
    // Dots only collapse for Gmail.
    assert.equal(getInboxIdentity("c.m@tickettock.app"), "c.m@tickettock.app")

    assert.equal(
      checkAttribution({
        user: { ...user, email: "c.misippo+friend1@gmail.com" },
        referrer: { ...referrer, email: "cmisippo@gmail.com" },
        referrerAncestors: [],
      }),
      "self_referral",
    )
  })

  test("circular referral", () => {
    assert.equal(
      checkAttribution({ user, referrer, referrerAncestors: ["u-other", "u-new"] }),
      "circular_referral",
    )
  })

  test("already referred: the first referrer keeps it", () => {
    assert.equal(
      checkAttribution({
        user: { ...user, referredByUserId: "u-first" },
        referrer,
        referrerAncestors: [],
      }),
      "already_referred",
    )
  })

  test("inactive referrer", () => {
    assert.equal(
      checkAttribution({
        user,
        referrer: { ...referrer, accountStatus: "suspended" },
        referrerAncestors: [],
      }),
      "referrer_inactive",
    )
  })
})

// ---- on/off switch ------------------------------------------------------------

describe("on/off switch", () => {
  const MANAGED = [
    "DEPLOY_ENV",
    "STRIPE_SECRET_KEY",
    "MONGODB_DB_NAME",
    "APP_URL",
    "NEXT_PUBLIC_APP_URL",
    "AUTH_URL",
    "STAGING_EMAIL_ALLOWLIST",
    "SUPPORT_NOTIFICATION_EMAILS",
    "NEXT_PUBLIC_TOCKMISSION_ENABLED",
  ]

  const saved = Object.fromEntries(MANAGED.map(name => [name, process.env[name]]))

  after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name]
      } else {
        process.env[name] = value
      }
    }
  })

  function apply(settings) {
    for (const name of MANAGED) {
      delete process.env[name]
    }

    Object.assign(process.env, settings)
  }

  // Dummy values only. None of these are real credentials or services.
  const LIVE_LIKE = {
    STRIPE_SECRET_KEY: "sk_live_dummy_not_a_real_key",
    MONGODB_DB_NAME: "tickettock",
    APP_URL: "https://www.tickettock.app",
    NEXT_PUBLIC_APP_URL: "https://tickettock.app",
    AUTH_URL: "https://www.tickettock.app",
  }

  const GOOD_STAGING = {
    DEPLOY_ENV: "staging",
    STRIPE_SECRET_KEY: "sk_test_dummy_not_a_real_key",
    MONGODB_DB_NAME: "tickettock_staging",
    APP_URL: "https://staging.tickettock.app",
    NEXT_PUBLIC_APP_URL: "https://staging.tickettock.app",
    AUTH_URL: "https://staging.tickettock.app",
  }

  test("live build: off by default", () => {
    apply(LIVE_LIKE)
    const nextConfig = load("nextConfig").default
    assert.equal(nextConfig.env.NEXT_PUBLIC_TOCKMISSION_ENABLED, "false")
  })

  test("staging build: always on", () => {
    apply(GOOD_STAGING)
    const nextConfig = load("nextConfig").default
    assert.equal(nextConfig.env.NEXT_PUBLIC_TOCKMISSION_ENABLED, "true")
  })

  test("the code only treats exactly \"true\" as on", () => {
    apply({ NEXT_PUBLIC_TOCKMISSION_ENABLED: "false" })
    assert.equal(load("features").TOCKMISSION_ENABLED, false)

    apply({ NEXT_PUBLIC_TOCKMISSION_ENABLED: "TRUE" })
    assert.equal(load("features").TOCKMISSION_ENABLED, false)

    apply({})
    assert.equal(load("features").TOCKMISSION_ENABLED, false)

    apply({ NEXT_PUBLIC_TOCKMISSION_ENABLED: "true" })
    assert.equal(load("features").TOCKMISSION_ENABLED, true)
  })
})
