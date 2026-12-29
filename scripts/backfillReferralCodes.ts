// scripts/backfillReferralCodes.ts
//
// TockMission: gives every existing account a referral code (TOCK-XXXX).
// Safe to run more than once: accounts that already have a code are skipped.
//
// Only runs against a database whose name contains "staging", unless
// --live is passed (for the day TockMission is switched on in production).
//
//   npx tsx scripts/backfillReferralCodes.ts          # staging
//   npx tsx scripts/backfillReferralCodes.ts --live   # production, later

import mongoose from "mongoose"

import {
  loadEnvConfig,
} from "@next/env"

import {
  generateReferralCode,
  getCodeLengthForAttempt,
} from "@/lib/referrals/referralCodes"
import User from "@/models/User"

const MAX_ATTEMPTS = 15

async function backfillReferralCodes() {
  loadEnvConfig(process.cwd())

  const mongoUri = process.env.MONGODB_URI
  const databaseName = process.env.MONGODB_DB_NAME

  if (!mongoUri) {
    throw new Error("MONGODB_URI is not configured.")
  }

  const allowLive = process.argv.includes("--live")

  if (!allowLive && !databaseName?.toLowerCase().includes("staging")) {
    throw new Error(
      'Refusing to run: MONGODB_DB_NAME does not contain "staging". Pass --live to run on production.',
    )
  }

  await mongoose.connect(mongoUri, databaseName ? { dbName: databaseName } : {})

  // Builds the unique referralCode index before codes are written.
  await User.syncIndexes()

  const users = await User.find({
    $or: [
      { referralCode: null },
      { referralCode: { $exists: false } },
    ],
  })
    .select("_id")
    .lean()

  let created = 0
  let failed = 0

  for (const user of users) {
    let done = false

    for (let attempt = 0; attempt < MAX_ATTEMPTS && !done; attempt += 1) {
      try {
        const result = await User.updateOne(
          {
            _id: user._id,
            $or: [
              { referralCode: null },
              { referralCode: { $exists: false } },
            ],
          },
          { $set: { referralCode: generateReferralCode(getCodeLengthForAttempt(attempt)) } },
        )

        if (result.modifiedCount === 1) {
          created += 1
        }

        done = true
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) {
          throw error
        }
      }
    }

    if (!done) {
      failed += 1
    }
  }

  console.log(`Referral codes: ${created} created, ${failed} failed, ${users.length} checked.`)
}

backfillReferralCodes()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await mongoose.connection.close()
  })
