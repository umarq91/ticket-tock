// scripts/resale-skip-wait-dev.mjs
//
// Testing only: npm run resale:skip-wait (with npm run dev running).
// Ends the "event end + 72 hours" wait for sales by the fake
// @tickettock.test sellers whose transfer proof was approved (or, for older
// sales, that the buyer confirmed), then runs the resale job the way the live site
// does every 10 minutes. Only a DEVELOPMENT database and a local app.

import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const mongoose = createRequire(import.meta.url)("mongoose")
process.loadEnvFile(path.join(root, ".env.local"))
const { MONGODB_URI, MONGODB_DB_NAME, CRON_SECRET } = process.env
const appUrl = new URL(process.env.SEED_APP_URL ?? "http://localhost:3001")

if (!MONGODB_URI || !MONGODB_DB_NAME?.toLowerCase().includes("dev")) {
  throw new Error('Refusing to run: MONGODB_DB_NAME must contain "dev".')
}
if (appUrl.hostname !== "localhost" && !appUrl.hostname.endsWith(".localhost")) {
  throw new Error("SEED_APP_URL must be a localhost address.")
}

try {
  await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 15000 })
  const { db } = mongoose.connection
  const sellers = await db.collection("users")
    .find({ email: /@tickettock\.test$/ }).project({ _id: 1 }).toArray()
  const runJob = async () => {
    const response = await fetch(new URL("/api/cron/external-resale", appUrl), {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    })
    const { summary } = await response.json().catch(() => ({}))
    return summary ?? `job failed (${response.status})`
  }
  // First run: checks the buyer emails, which can move the date by a day.
  await runJob()
  const { modifiedCount } = await db.collection("externalresaleorders").updateMany(
    { sellerId: { $in: sellers.map(({ _id }) => _id) }, payoutEligibleAt: { $gt: new Date() },
      $or: [{ status: "delivered" }, { status: "transfer_sent", transferReviewRequired: true, transferReviewStatus: "approved" }] },
    { $set: { payoutEligibleAt: new Date() } },
  )
  const summary = await runJob()
  console.log(`Wait skipped for ${modifiedCount} sale(s). Now ready to pay: ${summary.payoutsDue ?? summary}`)
} catch (error) {
  console.error("Failed:", String(error?.message ?? error).replace(/\/\/[^@\s]+@/g, "//***@"))
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
