// scripts/ci-annotate-log.mjs
//
// CI helper: posts the last lines of a log file as one GitHub error
// annotation, so a failure's real cause is visible on the pull request.
//
// Usage: node scripts/ci-annotate-log.mjs "<title>" <log-file> [lines]

import fs from "node:fs"

const [title = "Step failed", logPath, linesText = "30"] = process.argv.slice(2)

const output =
  logPath && fs.existsSync(logPath)
    ? fs
        .readFileSync(logPath, "utf8")
        .trim()
        .split("\n")
        .slice(-Number(linesText))
        .join("\n")
    : "(no output captured)"

const escapeData = value =>
  String(value)
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A")

const escapeProperty = value =>
  escapeData(value).replaceAll(":", "%3A").replaceAll(",", "%2C")

console.log(`::error title=${escapeProperty(title)}::${escapeData(output)}`)
