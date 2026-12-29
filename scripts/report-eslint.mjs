// scripts/report-eslint.mjs
//
// CI helper: turns an ESLint JSON report into GitHub annotations so errors
// are visible on the pull request, then exits with ESLint's status.
//
// Usage: node scripts/report-eslint.mjs <report.json> <eslint-output.log> <exit-status>

import fs from "node:fs"
import path from "node:path"

const [reportPath, logPath, statusText = "1"] = process.argv.slice(2)
const status = Number(statusText)

// GitHub annotation messages are single-line; escape per the workflow
// command format.
const escapeData = value =>
  String(value)
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A")

const escapeProperty = value =>
  escapeData(value).replaceAll(":", "%3A").replaceAll(",", "%2C")

let results

try {
  results = JSON.parse(fs.readFileSync(reportPath, "utf8"))
} catch {
  const output = fs.existsSync(logPath)
    ? fs.readFileSync(logPath, "utf8").trim().split("\n").slice(-25).join("\n")
    : "(no output)"

  console.log(
    `::error title=ESLint did not produce a report::${escapeData(output)}`,
  )
  process.exit(status || 1)
}

let errors = 0
let warnings = 0
const errorLocations = []

for (const result of results) {
  const file = path.relative(process.cwd(), result.filePath)

  for (const message of result.messages) {
    if (message.severity === 2) {
      errors += 1
      errorLocations.push(`${file}:${message.line ?? 1} (${message.ruleId ?? "eslint"})`)
      console.log(
        `::error file=${escapeProperty(file)},line=${message.line ?? 1},col=${message.column ?? 1}::${escapeData(`${message.ruleId ?? "eslint"}: ${message.message}`)}`,
      )
    } else {
      warnings += 1
    }
  }
}

// GitHub shows at most 10 error annotations per step, so the summary also
// lists every error location.
console.log(
  `::notice title=ESLint summary::${escapeData(
    [`${errors} error(s), ${warnings} warning(s)`, ...errorLocations].join("\n"),
  )}`,
)

process.exit(errors > 0 ? 1 : status)
