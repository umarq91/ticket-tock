import fs from "node:fs/promises"
import path from "node:path"

import * as deepl from "deepl-node"

const sourcePath =
  path.resolve(
    "messages/en.json",
  )

const outputPath =
  path.resolve(
    "messages/pt-BR.json",
  )

const apiKey = "e638d8c1-b7ea-4a79-8bf2-d678dae0f831:fx"

const translator =
  new deepl.DeepLClient(
    apiKey,
    {
      appInfo: {
        appName:
          "Ticket-Tock",

        appVersion:
          "0.1.0",
      },
    },
  )

function collectStrings(
  value,
  currentPath = [],
  strings = [],
) {
  if (
    typeof value ===
    "string"
  ) {
    strings.push({
      path: currentPath,
      value,
    })

    return strings
  }

  if (Array.isArray(value)) {
    value.forEach(
      (
        item,
        index,
      ) => {
        collectStrings(
          item,
          [
            ...currentPath,
            index,
          ],
          strings,
        )
      },
    )

    return strings
  }

  if (
    value &&
    typeof value ===
      "object"
  ) {
    for (
      const [
        key,
        childValue,
      ] of Object.entries(
        value,
      )
    ) {
      collectStrings(
        childValue,
        [
          ...currentPath,
          key,
        ],
        strings,
      )
    }
  }

  return strings
}

function setNestedValue(
  target,
  valuePath,
  value,
) {
  let current =
    target

  for (
    let index = 0;
    index <
    valuePath.length - 1;
    index += 1
  ) {
    current =
      current[
        valuePath[index]
      ]
  }

  current[
    valuePath[
      valuePath.length - 1
    ]
  ] = value
}

function protectMessage(
  message,
) {
  const tokens = []

  function createToken(
    value,
  ) {
    const index =
      tokens.length

    tokens.push(value)

    return `<x id="${index}"/>`
  }

  let protectedMessage =
    message

  protectedMessage =
    protectedMessage.replace(
      /\{[a-zA-Z0-9_.-]+\}/g,
      (match) =>
        createToken(match),
    )

  protectedMessage =
    protectedMessage.replace(
      /\{[a-zA-Z0-9_.-]+\s*,\s*(?:plural|selectordinal|select)\s*,/g,
      (match) =>
        createToken(match),
    )

  protectedMessage =
    protectedMessage.replace(
      /(?:=?[a-zA-Z0-9_.-]+)\s*\{/g,
      (match) =>
        createToken(match),
    )

  protectedMessage =
    protectedMessage.replace(
      /\}/g,
      (match) =>
        createToken(match),
    )

  return {
    text:
      `<root>${protectedMessage}</root>`,

    tokens,
  }
}

function restoreMessage(
  translatedText,
  tokens,
) {
  let restored =
    translatedText
      .replace(
        /^<root>/,
        "",
      )
      .replace(
        /<\/root>$/,
        "",
      )

  restored =
    restored.replace(
      /<x\s+id=["'](\d+)["']\s*\/>/g,
      (
        _match,
        indexValue,
      ) => {
        const token =
          tokens[
            Number(
              indexValue,
            )
          ]

        if (
          token === undefined
        ) {
          throw new Error(
            `Unknown translation placeholder ${indexValue}.`,
          )
        }

        return token
      },
    )

  if (
    restored.includes("<x")
  ) {
    throw new Error(
      "A translation placeholder could not be restored.",
    )
  }

  return restored
}

function getVariableNames(
  message,
) {
  return [
    ...message.matchAll(
      /\{([a-zA-Z0-9_.-]+)(?:\s*[,}])/g,
    ),
  ]
    .map(
      (match) =>
        match[1],
    )
    .sort()
}

function validateVariables(
  source,
  translation,
  messagePath,
) {
  const sourceVariables =
    getVariableNames(
      source,
    )

  const translatedVariables =
    getVariableNames(
      translation,
    )

  if (
    JSON.stringify(
      sourceVariables,
    ) !==
    JSON.stringify(
      translatedVariables,
    )
  ) {
    throw new Error(
      `Translation variables changed at ${messagePath}.`,
    )
  }
}

function createBatches(
  entries,
) {
  const batches = []

  let currentBatch = []
  let currentCharacters = 0

  for (
    const entry of entries
  ) {
    const characters =
      entry.protectedText
        .length

    if (
      currentBatch.length >=
        40 ||
      currentCharacters +
        characters >
        50000
    ) {
      batches.push(
        currentBatch,
      )

      currentBatch = []
      currentCharacters = 0
    }

    currentBatch.push(
      entry,
    )

    currentCharacters +=
      characters
  }

  if (
    currentBatch.length >
    0
  ) {
    batches.push(
      currentBatch,
    )
  }

  return batches
}

const sourceMessages =
  JSON.parse(
    await fs.readFile(
      sourcePath,
      "utf8",
    ),
  )

const outputMessages =
  structuredClone(
    sourceMessages,
  )

const strings =
  collectStrings(
    sourceMessages,
  ).map(
    (entry) => {
      const protectedValue =
        protectMessage(
          entry.value,
        )

      return {
        ...entry,

        protectedText:
          protectedValue.text,

        tokens:
          protectedValue.tokens,
      }
    },
  )

const batches =
  createBatches(strings)

console.log(
  `Translating ${strings.length} messages in ${batches.length} batches...`,
)

let translatedCount = 0

for (
  const [
    batchIndex,
    batch,
  ] of batches.entries()
) {
  const results =
    await translator.translateText(
      batch.map(
        (entry) =>
          entry.protectedText,
      ),
      "en",
      "pt-BR",
      {
        tagHandling:
          "xml",

        preserveFormatting:
          true,
      },
    )

  const resultList =
    Array.isArray(results)
      ? results
      : [results]

  if (
    resultList.length !==
    batch.length
  ) {
    throw new Error(
      "DeepL returned an unexpected number of translations.",
    )
  }

  for (
    let index = 0;
    index <
    batch.length;
    index += 1
  ) {
    const entry =
      batch[index]

    const result =
      resultList[index]

    const translatedValue =
      restoreMessage(
        result.text,
        entry.tokens,
      )

    const messagePath =
      entry.path.join(".")

    validateVariables(
      entry.value,
      translatedValue,
      messagePath,
    )

    setNestedValue(
      outputMessages,
      entry.path,
      translatedValue,
    )

    translatedCount += 1
  }

  console.log(
    `Completed batch ${batchIndex + 1}/${batches.length} — ${translatedCount}/${strings.length} messages`,
  )
}

await fs.writeFile(
  outputPath,
  `${JSON.stringify(
    outputMessages,
    null,
    2,
  )}\n`,
  "utf8",
)

console.log(
  `Portuguese translations written to ${outputPath}`,
)