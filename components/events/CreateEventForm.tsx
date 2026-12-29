// components/events/CreateEventForm.tsx

"use client"

import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  formatInTimeZone,
  fromZonedTime,
} from "date-fns-tz"
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  ImageIcon,
  Languages,
  LoaderCircle,
  MapPin,
  Save,
  Search,
  Ticket,
  UploadCloud,
  X,
} from "lucide-react"
import {
  ChangeEvent,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  useLocale,
  useTranslations,
} from "next-intl"

import { DateTimePicker } from "@/components/ui/DateTimePicker"
import { ChoiceButtons } from "@/components/ui/ChoiceButtons"
import {
  uploadEventImage,
  validateEventImage,
} from "@/lib/client/uploadEventImage"

interface CreateEventResponse {
  ok: boolean
  data?: {
    event: {
      id: string
      slug: string
      status: string
    }
  }
  error?: {
    code?: string
    details?: unknown
  }
}

const inputClassName =
  "mt-2 h-12 w-full rounded-xl border border-white/10 bg-[#0b0c0e] px-4 text-sm text-white outline-none transition placeholder:text-white/20 focus:border-[#c7ff1a]/60 focus:ring-2 focus:ring-[#c7ff1a]/10"

const textAreaClassName =
  "mt-2 w-full rounded-xl border border-white/10 bg-[#0b0c0e] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-white/20 focus:border-[#c7ff1a]/60 focus:ring-2 focus:ring-[#c7ff1a]/10"

// Length rules for the text fields. They match createEventSchema, which
// trims the text first, so the counts here ignore leading and trailing spaces.
const TEXT_LENGTH_RULES = {
  title: {
    minimum: 3,
    maximum: 160,
  },
  summary: {
    minimum: 10,
    maximum: 300,
  },
  description: {
    minimum: 20,
    maximum: 10000,
  },
} as const

type TextField =
  keyof typeof TEXT_LENGTH_RULES

const TEXT_FIELDS =
  Object.keys(
    TEXT_LENGTH_RULES,
  ) as TextField[]

// What's typed is kept on this device while creating an event, so a
// browser Back, a trackpad swipe or a closed tab doesn't lose it. Cleared
// once the event is created or with "Start over".
const DRAFT_STORAGE_KEY =
  "tt-create-event-draft-v1"

const DRAFT_MAX_AGE_MS =
  7 * 24 * 60 * 60 * 1000

const DRAFT_FIELDS = [
  "title",
  "summary",
  "description",
  "category",
  "minimumAge",
  "visibility",
  "addressLine2",
  "startsAt",
  "endsAt",
  "salesStartAt",
  "salesEndAt",
] as const

type DraftField =
  (typeof DRAFT_FIELDS)[number]

interface CreateEventDraft {
  savedAt: number
  values: Partial<Record<DraftField, string>>
  venueName: string
  addressQuery: string
  selectedAddress: AddressResult | null
}

function readDraft(): CreateEventDraft | null {
  try {
    const raw =
      window.localStorage.getItem(
        DRAFT_STORAGE_KEY,
      )

    if (!raw) {
      return null
    }

    const draft =
      JSON.parse(raw) as CreateEventDraft

    if (
      !draft?.savedAt ||
      Date.now() - draft.savedAt >
      DRAFT_MAX_AGE_MS
    ) {
      window.localStorage.removeItem(
        DRAFT_STORAGE_KEY,
      )
      return null
    }

    return draft
  } catch {
    return null
  }
}

function clearDraft() {
  try {
    window.localStorage.removeItem(
      DRAFT_STORAGE_KEY,
    )
  } catch {
    // Storage blocked: nothing kept.
  }
}

const invalidFieldClassName =
  " border-red-400/70! ring-2 ring-red-400/20! focus:border-red-400/70! focus:ring-red-400/20!"

const EVENT_CATEGORY_OPTIONS = [
  {
    value: "sports",
    translationKey:
      "Sports",
  },
  {
    value: "concerts",
    translationKey:
      "Concerts",
  },
  {
    value: "nightlife",
    translationKey:
      "Nightlife",
  },
  {
    value: "theater",
    translationKey:
      "Theater",
  },
  {
    value: "festivals",
    translationKey:
      "Festivals",
  },
  {
    value: "comedy",
    translationKey:
      "Comedy",
  },
  {
    value: "family",
    translationKey:
      "Family",
  },
  {
    value: "other",
    translationKey:
      "Other",
  },
] as const

interface AddressResult {
  name: string
  mapboxId: string
  address: string
  addressLine1: string
  city: string

  region:
  | string
  | null

  postalCode:
  | string
  | null

  country: string
  countryCode: string
  timezone: string

  geo: {
    type: "Point"

    coordinates: [
      number,
      number,
    ]
  }
}

interface VenueSuggestion {
  mapboxId: string
  name: string
  address: string
}

interface SuggestResponse {
  ok: boolean

  data?: {
    suggestions:
    VenueSuggestion[]
  }
}

interface RetrieveResponse {
  ok: boolean

  data?: {
    result:
    AddressResult
  }

  error?: {
    code?: string
  }
}

export function CreateEventForm() {

  const venueT =
    useTranslations(
      "CreateVenueForm",
    )

  const sessionToken =
    useRef(
      crypto.randomUUID(),
    )

  const [
    venueName,
    setVenueName,
  ] = useState("")

  const [
    addressQuery,
    setAddressQuery,
  ] = useState("")

  const [
    addressResults,
    setAddressResults,
  ] = useState<
    VenueSuggestion[]
  >([])

  const [
    selectedAddress,
    setSelectedAddress,
  ] = useState<
    AddressResult | null
  >(null)

  const [
    searchingAddress,
    setSearchingAddress,
  ] = useState(false)

  const formRef =
    useRef<HTMLFormElement>(null)

  // The draft brought back from this device, and a key that remounts the
  // fields so they show it.
  const [
    restoredDraft,
    setRestoredDraft,
  ] = useState<CreateEventDraft | null>(null)

  const [
    formKey,
    setFormKey,
  ] = useState(0)

  const draftTimer =
    useRef<number | null>(null)

  const draftReady =
    useRef(false)


  const t =
    useTranslations(
      "CreateEventForm",
    )

  const locale =
    useLocale()

  const categoryT =
    useTranslations(
      "EventCategories",
    )

  const router =
    useRouter()

  const [
    eventStartsAtValue,
    setEventStartsAtValue,
  ] = useState("")

  const [
    eventEndsAtValue,
    setEventEndsAtValue,
  ] = useState("")

  const [
    salesStartAtValue,
    setSalesStartAtValue,
  ] = useState("")

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  // Live character counts for the text fields with a minimum length.
  const [
    textLengths,
    setTextLengths,
  ] = useState({
    title: 0,
    summary: 0,
    description: 0,
  })

  // Turns on after a blocked submit, so fields that are too short go red
  // and say how many characters are missing.
  const [
    showTextProblems,
    setShowTextProblems,
  ] = useState(false)

  function textFieldTooShort(
    field: TextField,
  ) {
    return (
      showTextProblems &&
      textLengths[field] <
        TEXT_LENGTH_RULES[field].minimum
    )
  }

  function scrollToField(
    id: string,
  ) {
    const element =
      document.getElementById(id)

    // Scroll the field's whole block (label and message) into view.
    const target =
      element?.closest("div") ??
      element

    target?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    })
  }

  // Never block silently: highlight the first text field that is too
  // short, scroll to it and put the cursor in it.
  function showFirstTextProblem(
    lengths: Record<TextField, number>,
  ) {
    const first =
      TEXT_FIELDS.find(
        (field) =>
          lengths[field] <
          TEXT_LENGTH_RULES[field].minimum,
      )

    if (!first) {
      return false
    }

    setShowTextProblems(true)
    setErrorCode("check_text")

    const element =
      document.getElementById(first)

    element?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    })

    element?.focus({
      preventScroll: true,
    })

    return true
  }

  // The browser's own check runs before submit and only shows a small
  // bubble; for the text fields, show our message at the field instead.
  function handleInvalid(
    event: FormEvent<HTMLFormElement>,
  ) {
    const textProblem =
      TEXT_FIELDS.some(
        (field) =>
          textLengths[field] <
          TEXT_LENGTH_RULES[field].minimum,
      )

    if (!textProblem) {
      return
    }

    // The text fields come first in the form, so they are fixed first:
    // keep the browser from jumping to a later field.
    event.preventDefault()

    // Run after the browser has finished its own check.
    window.setTimeout(
      () =>
        showFirstTextProblem(
          textLengths,
        ),
      0,
    )
  }

  function trackLength(
    field: keyof typeof textLengths,
  ) {
    return (
      event: ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement
      >,
    ) => {
      const next = {
        ...textLengths,
        [field]:
          event.target.value.trim().length,
      }

      setTextLengths(next)

      // Once every text field is long enough, drop the message.
      if (
        TEXT_FIELDS.every(
          (name) =>
            next[name] >=
            TEXT_LENGTH_RULES[name].minimum,
        )
      ) {
        setErrorCode(
          (code) =>
            code === "check_text"
              ? null
              : code,
        )
      }
    }
  }

  // Problems with the four date fields, keyed by field name; each value is
  // an error code from the "errors" messages.
  const [
    dateErrors,
    setDateErrors,
  ] = useState<
    Record<string, string>
  >({})

  const [
    coverFile,
    setCoverFile,
  ] = useState<File | null>(
    null,
  )

  const [
    coverPreviewUrl,
    setCoverPreviewUrl,
  ] = useState<
    string | null
  >(null)

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) {
        URL.revokeObjectURL(
          coverPreviewUrl,
        )
      }
    }
  }, [coverPreviewUrl])

  // Results are cleared where the query changes (input handler) and when an
  // address is chosen (selectAddress), not here.
  useEffect(() => {
    if (
      selectedAddress ||
      addressQuery.trim()
        .length < 3
    ) {
      return
    }

    const controller =
      new AbortController()

    const timeout =
      window.setTimeout(
        async () => {
          setSearchingAddress(
            true,
          )

          try {
            const language =
              locale.startsWith(
                "pt",
              )
                ? "pt"
                : locale.startsWith(
                  "en",
                )
                  ? "en"
                  : "es"

            const response =
              await fetch(
                `/api/mapbox/search?q=${encodeURIComponent(
                  addressQuery,
                )}&language=${language}&sessionToken=${encodeURIComponent(
                  sessionToken.current,
                )}`,
                {
                  signal:
                    controller.signal,
                },
              )

            const result =
              (await response.json()) as
              SuggestResponse

            if (
              response.ok &&
              result.ok
            ) {
              setAddressResults(
                result.data
                  ?.suggestions ??
                [],
              )
            } else {
              setAddressResults(
                [],
              )
            }
          } catch (error) {
            if (
              error instanceof
              DOMException &&
              error.name ===
              "AbortError"
            ) {
              return
            }

            setAddressResults(
              [],
            )
          } finally {
            setSearchingAddress(
              false,
            )
          }
        },
        450,
      )

    return () => {
      window.clearTimeout(
        timeout,
      )

      controller.abort()
    }
  }, [
    addressQuery,
    locale,
    selectedAddress,
  ])

  async function selectAddress(
    suggestion:
      VenueSuggestion,
  ) {
    setSearchingAddress(true)
    setAddressResults([])
    setErrorCode(null)

    try {
      const language =
        locale.startsWith("pt")
          ? "pt"
          : locale.startsWith(
            "en",
          )
            ? "en"
            : "es"

      const response =
        await fetch(
          `/api/mapbox/search?mapboxId=${encodeURIComponent(
            suggestion.mapboxId,
          )}&language=${language}&sessionToken=${encodeURIComponent(
            sessionToken.current,
          )}`,
        )

      const result =
        (await response.json()) as
        RetrieveResponse

      const address =
        result.data?.result

      if (
        !response.ok ||
        !result.ok ||
        !address
      ) {
        setErrorCode(
          result.error?.code ??
          "address_search_failed",
        )

        return
      }

      setSelectedAddress(
        address,
      )

      setVenueName(
        address.name,
      )

      setAddressQuery(
        `${address.name}, ${address.address}`,
      )
    } catch {
      setErrorCode(
        "network_error",
      )
    } finally {
      setSearchingAddress(
        false,
      )
    }
  }

  function handleCoverChange(
    event:
      ChangeEvent<HTMLInputElement>,
  ) {
    const file =
      event.target.files?.[0]

    if (!file) {
      return
    }

    setErrorCode(null)

    try {
      validateEventImage(
        file,
      )

      if (coverPreviewUrl) {
        URL.revokeObjectURL(
          coverPreviewUrl,
        )
      }

      setCoverFile(file)

      setCoverPreviewUrl(
        URL.createObjectURL(
          file,
        ),
      )
    } catch (error) {
      setCoverFile(null)

      setCoverPreviewUrl(
        null,
      )

      setErrorCode(
        error instanceof Error
          ? error.message
          : "invalid_file",
      )

      event.target.value =
        ""
    }
  }

  function removeCoverImage() {
    if (coverPreviewUrl) {
      URL.revokeObjectURL(
        coverPreviewUrl,
      )
    }

    setCoverFile(null)

    setCoverPreviewUrl(
      null,
    )
  }

  const selectedTimezone =
    selectedAddress?.timezone ??
    "America/Mexico_City"

  const currentVenueDateTime =
    selectedAddress
      ? formatInTimeZone(
        new Date(),
        selectedTimezone,
        "yyyy-MM-dd'T'HH:mm",
      )
      : ""

  const salesEndMinimum =
    salesStartAtValue >
      currentVenueDateTime
      ? salesStartAtValue
      : currentVenueDateTime

  function clearDateError(
    field: string,
  ) {
    setDateErrors(
      (current) => {
        if (!current[field]) {
          return current
        }

        const next = {
          ...current,
        }

        delete next[field]

        return next
      },
    )
  }

  function saveDraftNow() {
    const form =
      formRef.current

    if (
      !form ||
      !draftReady.current
    ) {
      return
    }

    const formData =
      new FormData(form)

    const values:
      Partial<Record<DraftField, string>> = {}

    for (const field of DRAFT_FIELDS) {
      const value =
        formData.get(field)

      if (
        typeof value === "string" &&
        value !== ""
      ) {
        values[field] = value
      }
    }

    // Nothing worth keeping yet (the defaults alone).
    const typed =
      Object.keys(values).some(
        (field) =>
          field !== "visibility",
      ) ||
      venueName.trim() !== "" ||
      addressQuery.trim() !== ""

    try {
      if (!typed) {
        window.localStorage.removeItem(
          DRAFT_STORAGE_KEY,
        )
        return
      }

      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          values,
          venueName,
          addressQuery,
          selectedAddress,
        } satisfies CreateEventDraft),
      )
    } catch {
      // Storage full or blocked: carry on without a draft.
    }
  }

  // Saves shortly after each change (date pickers update their hidden
  // field after rendering, so this runs after that).
  function scheduleDraftSave() {
    if (draftTimer.current) {
      window.clearTimeout(
        draftTimer.current,
      )
    }

    draftTimer.current =
      window.setTimeout(
        saveDraftNow,
        400,
      )
  }

  // Bring back what was typed on this device last time. Runs just after
  // the first render (the saved draft only exists in the browser).
  useEffect(() => {
    const timer =
      window.setTimeout(() => {
        const draft =
          readDraft()

        if (draft) {
          setRestoredDraft(draft)
          setVenueName(draft.venueName ?? "")
          setAddressQuery(draft.addressQuery ?? "")
          setSelectedAddress(draft.selectedAddress ?? null)
          setEventStartsAtValue(draft.values.startsAt ?? "")
          setEventEndsAtValue(draft.values.endsAt ?? "")
          setSalesStartAtValue(draft.values.salesStartAt ?? "")
          setTextLengths({
            title:
              draft.values.title?.trim().length ?? 0,
            summary:
              draft.values.summary?.trim().length ?? 0,
            description:
              draft.values.description?.trim().length ?? 0,
          })
          setFormKey((key) => key + 1)
        }

        draftReady.current = true
      }, 0)

    return () => {
      window.clearTimeout(timer)

      if (draftTimer.current) {
        window.clearTimeout(
          draftTimer.current,
        )
      }
    }
  }, [])

  // The venue lives in state, not in a form field.
  useEffect(() => {
    scheduleDraftSave()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    venueName,
    addressQuery,
    selectedAddress,
  ])

  function startOver() {
    clearDraft()
    setRestoredDraft(null)
    setVenueName("")
    setAddressQuery("")
    setSelectedAddress(null)
    setEventStartsAtValue("")
    setEventEndsAtValue("")
    setSalesStartAtValue("")
    setTextLengths({
      title: 0,
      summary: 0,
      description: 0,
    })
    setShowTextProblems(false)
    setErrorCode(null)
    setDateErrors({})
    setFormKey((key) => key + 1)
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (submitting) {
      return
    }

    // The server trims text before checking its length, so check the
    // trimmed text here and point at the field instead of a vague error.
    const typedData =
      new FormData(
        event.currentTarget,
      )

    const typedLengths =
      Object.fromEntries(
        TEXT_FIELDS.map(
          (field) => [
            field,
            String(
              typedData.get(field) ?? "",
            ).trim().length,
          ],
        ),
      ) as Record<TextField, number>

    setTextLengths(typedLengths)

    if (
      showFirstTextProblem(
        typedLengths,
      )
    ) {
      return
    }

    if (!selectedAddress) {
      setErrorCode(
        "select_address",
      )

      scrollToField("venueAddress")

      return
    }


    const form =
      event.currentTarget

    const formData =
      new FormData(form)

    const getValue = (
      name: string,
    ) =>
      String(
        formData.get(name) ?? "",
      ).trim()

    // Check the dates here so each problem shows under its own field,
    // instead of a vague error from the server. Values are venue local
    // times in one format, so plain text comparison orders them.
    const dateValues = {
      startsAt:
        getValue("startsAt"),
      endsAt:
        getValue("endsAt"),
      salesStartAt:
        getValue("salesStartAt"),
      // Left empty, ticket sales run until the event ends (Cantina item 2).
      salesEndAt:
        getValue("salesEndAt") ||
        getValue("endsAt"),
    }

    const nextDateErrors:
      Record<string, string> = {}

    for (
      const [
        field,
        value,
      ] of Object.entries(dateValues)
    ) {
      if (!value) {
        nextDateErrors[field] =
          "date_required"
      }
    }

    if (
      dateValues.startsAt &&
      dateValues.startsAt <=
        currentVenueDateTime
    ) {
      nextDateErrors.startsAt ??=
        "event_start_in_past"
    }

    if (
      dateValues.startsAt &&
      dateValues.endsAt &&
      dateValues.endsAt <=
        dateValues.startsAt
    ) {
      nextDateErrors.endsAt ??=
        "event_end_before_start"
    }

    if (dateValues.salesEndAt) {
      if (
        dateValues.salesEndAt <=
        currentVenueDateTime
      ) {
        nextDateErrors.salesEndAt ??=
          "sales_end_in_past"
      } else if (
        dateValues.salesStartAt &&
        dateValues.salesEndAt <=
          dateValues.salesStartAt
      ) {
        nextDateErrors.salesEndAt ??=
          "sales_end_before_start"
      } else if (
        dateValues.endsAt &&
        dateValues.salesEndAt >
          dateValues.endsAt
      ) {
        nextDateErrors.salesEndAt ??=
          "sales_end_after_event_end"
      }
    }

    setDateErrors(nextDateErrors)

    const firstProblem =
      [
        "startsAt",
        "endsAt",
        "salesStartAt",
        "salesEndAt",
      ].find(
        (field) =>
          nextDateErrors[field],
      )

    if (firstProblem) {
      setErrorCode("check_dates")

      document
        .getElementById(firstProblem)
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        })

      return
    }

    setSubmitting(true)
    setErrorCode(null)

    try {
      const timezone =
        selectedTimezone

      const startsAt =
        fromZonedTime(
          getValue("startsAt"),
          timezone,
        )

      const endsAt =
        fromZonedTime(
          getValue("endsAt"),
          timezone,
        )

      const salesStartAt =
        fromZonedTime(
          getValue(
            "salesStartAt",
          ),
          timezone,
        )

      const salesEndAt =
        fromZonedTime(
          getValue(
            "salesEndAt",
          ) ||
            getValue(
              "endsAt",
            ),
          timezone,
        )

      const minimumAgeValue =
        getValue("minimumAge")

      const response =
        await fetch(
          "/api/promoter/events",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              sourceLocaleHint:
                locale === "pt-BR"
                  ? "pt-BR"
                  : locale === "en"
                    ? "en"
                    : "es-MX",

              content: {
                title:
                  getValue("title"),

                summary:
                  getValue("summary"),

                description:
                  getValue(
                    "description",
                  ),
              },

              category:
                getValue(
                  "category",
                ),

              location: {
                venueName:
                  venueName.trim(),

                addressLine1:
                  selectedAddress
                    .addressLine1,

                addressLine2:
                  getValue(
                    "addressLine2",
                  ) || null,

                city:
                  selectedAddress.city,

                region:
                  selectedAddress.region,

                postalCode:
                  selectedAddress
                    .postalCode,

                country:
                  selectedAddress.country,

                countryCode:
                  selectedAddress
                    .countryCode,

                timezone:
                  selectedAddress.timezone,

                mapboxId:
                  selectedAddress.mapboxId,

                geo:
                  selectedAddress.geo,
              },

              startsAt:
                startsAt.toISOString(),

              endsAt:
                endsAt.toISOString(),

              salesStartAt:
                salesStartAt.toISOString(),

              salesEndAt:
                salesEndAt.toISOString(),

              timezone,

              galleryImages: [],

              ...(minimumAgeValue
                ? {
                  minimumAge:
                    Number(
                      minimumAgeValue,
                    ),
                }
                : {}),

              visibility:
                getValue(
                  "visibility",
                ),
            }),
          },
        )

      const result =
        (await response.json()) as
        CreateEventResponse

      if (
        !response.ok ||
        !result.ok ||
        !result.data?.event
      ) {
        const serverFieldErrors =
          (
            result.error?.details as
              | {
                fieldErrors?: Record<
                  string,
                  string[] | undefined
                >
              }
              | undefined
          )?.fieldErrors ?? {}

        const serverDateErrors:
          Record<string, string> = {}

        for (
          const field of [
            "startsAt",
            "endsAt",
            "salesStartAt",
            "salesEndAt",
          ]
        ) {
          const code =
            serverFieldErrors[field]?.[0]

          if (code) {
            serverDateErrors[field] =
              t.has(`errors.${code}`)
                ? code
                : "date_invalid"
          }
        }

        setDateErrors(serverDateErrors)

        setErrorCode(
          Object.keys(serverDateErrors).length > 0
            ? "check_dates"
            : result.error?.code ??
              "unknown_error",
        )

        return
      }

      const createdEventId =
        result.data.event.id

      // Created: the draft on this device is no longer needed.
      clearDraft()

      // The cover is optional: without one the event gets the branded
      // default cover (lib/events/defaultCover.tsx).
      try {
        if (coverFile) {
          await uploadEventImage({
            eventId:
              createdEventId,

            file:
              coverFile,

            kind: "cover",
          })
        }
      } catch (uploadError) {
        console.error(
          "Cover upload error:",
          uploadError,
        )

        router.push(
          `/dashboard/events/${createdEventId}/edit?section=images&error=cover_upload_failed`,
        )

        router.refresh()

        return
      }

      router.push(
        `/dashboard/events/${createdEventId}/edit?section=tickets`,
      )

      router.refresh()
    } catch (error) {
      console.error(
        "Create event error:",
        error,
      )

      setErrorCode(
        "network_error",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      key={formKey}
      ref={formRef}
      onSubmit={
        handleSubmit
      }
      onInvalidCapture={
        handleInvalid
      }
      onChange={
        scheduleDraftSave
      }
      className="mt-6 space-y-6"
    >
      {restoredDraft && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#45dfff]/40 bg-[#45dfff]/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold text-white">
            {t("draft.restored")}
          </p>

          <button
            type="button"
            onClick={startOver}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-white/25 px-5 text-xs font-black text-white transition hover:border-white/50"
          >
            {t("draft.startOver")}
          </button>
        </div>
      )}

      {errorCode && (
        <div
          role="alert"
          className="flex gap-3 rounded-2xl border border-red-400/15 bg-red-400/5 p-4 text-sm text-red-200"
        >
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0"
          />

          <p>
            {t.has(
              `errors.${errorCode}`,
            )
              ? t(
                `errors.${errorCode}`,
              )
              : t(
                "errors.unknown_error",
              )}
          </p>
        </div>
      )}

      <FormSection
        icon={Languages}
        title={
          t(
            "sections.content.title",
          )
        }
        description={
          t(
            "sections.content.description",
          )
        }
      >
        <div>
          <label
            htmlFor="title"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.title.label",
            )}
          </label>

          <input
            id="title"
            name="title"
            defaultValue={
              restoredDraft?.values.title
            }
            type="text"
            required
            minLength={
              TEXT_LENGTH_RULES.title.minimum
            }
            maxLength={
              TEXT_LENGTH_RULES.title.maximum
            }
            autoComplete="off"
            placeholder={
              t(
                "fields.title.placeholder",
              )
            }
            aria-describedby="title-count"
            onChange={trackLength("title")}
            aria-invalid={
              textFieldTooShort("title") ||
              undefined
            }
            className={
              inputClassName +
              (textFieldTooShort("title")
                ? invalidFieldClassName
                : "")
            }
          />

          <CharacterCount
            id="title-count"
            count={textLengths.title}
            minimum={
              TEXT_LENGTH_RULES.title.minimum
            }
            maximum={
              TEXT_LENGTH_RULES.title.maximum
            }
            tooShort={
              textFieldTooShort("title")
            }
          />
        </div>

        <div>
          <label
            htmlFor="summary"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.summary.label",
            )}
          </label>

          <textarea
            id="summary"
            name="summary"
            defaultValue={
              restoredDraft?.values.summary
            }
            required
            minLength={
              TEXT_LENGTH_RULES.summary.minimum
            }
            maxLength={
              TEXT_LENGTH_RULES.summary.maximum
            }
            rows={3}
            placeholder={
              t(
                "fields.summary.placeholder",
              )
            }
            aria-describedby="summary-count"
            onChange={trackLength("summary")}
            aria-invalid={
              textFieldTooShort("summary") ||
              undefined
            }
            className={
              textAreaClassName +
              (textFieldTooShort("summary")
                ? invalidFieldClassName
                : "")
            }
          />

          <CharacterCount
            id="summary-count"
            count={textLengths.summary}
            minimum={
              TEXT_LENGTH_RULES.summary.minimum
            }
            maximum={
              TEXT_LENGTH_RULES.summary.maximum
            }
            tooShort={
              textFieldTooShort("summary")
            }
          />
        </div>

        <div>
          <label
            htmlFor="description"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.description.label",
            )}
          </label>

          <textarea
            id="description"
            name="description"
            defaultValue={
              restoredDraft?.values.description
            }
            required
            minLength={
              TEXT_LENGTH_RULES.description.minimum
            }
            maxLength={
              TEXT_LENGTH_RULES.description.maximum
            }
            rows={8}
            placeholder={
              t(
                "fields.description.placeholder",
              )
            }
            aria-describedby="description-count"
            onChange={trackLength("description")}
            aria-invalid={
              textFieldTooShort("description") ||
              undefined
            }
            className={
              textAreaClassName +
              (textFieldTooShort("description")
                ? invalidFieldClassName
                : "")
            }
          />

          <CharacterCount
            id="description-count"
            count={textLengths.description}
            minimum={
              TEXT_LENGTH_RULES.description.minimum
            }
            maximum={
              TEXT_LENGTH_RULES.description.maximum
            }
            tooShort={
              textFieldTooShort("description")
            }
          />
        </div>
      </FormSection>

      <FormSection
        icon={Ticket}
        title={
          t(
            "sections.details.title",
          )
        }
        description={
          t(
            "sections.details.description",
          )
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {/* Buttons in TicketTock colours instead of a dropdown; "Other"
              covers anything not listed. */}
          <div className="sm:col-span-2">
            <p
              id="category-label"
              className="text-sm font-semibold text-white"
            >
              {t(
                "fields.category",
              )}
            </p>

            <ChoiceButtons
              id="category"
              name="category"
              required
              ariaLabelledBy="category-label"
              defaultValue={
                restoredDraft?.values.category
              }
              options={EVENT_CATEGORY_OPTIONS.map(
                ({
                  value,
                  translationKey,
                }) => ({
                  value,
                  label:
                    categoryT(
                      translationKey,
                    ),
                }),
              )}
            />
          </div>

          <div>
            <label
              htmlFor="minimumAge"
              className="text-sm font-semibold text-white"
            >
              {t(
                "fields.minimumAge",
              )}
            </label>

            <input
              id="minimumAge"
              name="minimumAge"
              defaultValue={
                restoredDraft?.values.minimumAge
              }
              type="number"
              min={0}
              max={100}
              placeholder={t("fields.agePlaceholder")}
              className={inputClassName}
            />
            <p className="mt-2 text-xs leading-5 text-white/60">{t("fields.ageHint")}</p>
          </div>

          <div className="sm:col-span-2">
            <p
              id="visibility-label"
              className="text-sm font-semibold text-white"
            >
              {t(
                "fields.visibility.label",
              )}
            </p>

            <ChoiceButtons
              id="visibility"
              name="visibility"
              ariaLabelledBy="visibility-label"
              defaultValue={
                restoredDraft?.values.visibility ??
                "public"
              }
              options={[
                {
                  value: "public",
                  label: t(
                    "fields.visibility.public",
                  ),
                  hint: t(
                    "fields.visibility.publicHint",
                  ),
                },
                {
                  value: "unlisted",
                  label: t(
                    "fields.visibility.unlisted",
                  ),
                  hint: t(
                    "fields.visibility.unlistedHint",
                  ),
                },
              ]}
            />
          </div>
        </div>
      </FormSection>

      <FormSection
        icon={MapPin}
        title={t(
          "sections.venue.title",
        )}
        description={t(
          "sections.venue.description",
        )}
      >
        <div className="relative">
          <label
            htmlFor="venueAddress"
            className="text-sm font-semibold text-white"
          >
            {venueT(
              "fields.address",
            )}
          </label>

          <div className="relative">
            {searchingAddress ? (
              <LoaderCircle
                aria-hidden="true"
                className="absolute left-4 top-6 h-4 w-4 animate-spin text-[#c7ff1a]"
              />
            ) : (
              <Search
                aria-hidden="true"
                className="absolute left-4 top-6 h-4 w-4 text-white/70"
              />
            )}

            <input
              id="venueAddress"
              type="search"
              required
              value={addressQuery}
              autoComplete="off"
              placeholder={venueT(
                "fields.addressPlaceholder",
              )}
              onChange={(
                event,
              ) => {
                setAddressQuery(
                  event.target.value,
                )

                setSelectedAddress(
                  null,
                )

                // Too short to search: clear old results (as before).
                if (
                  event.target.value
                    .trim().length < 3
                ) {
                  setAddressResults([])
                }
              }}
              className={`${inputClassName} pl-11`}
            />
          </div>

          {addressResults.length >
            0 && (
              <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#15181b] shadow-2xl">
                {addressResults.map(
                  (result) => (
                    <button
                      key={
                        result.mapboxId
                      }
                      type="button"
                      onClick={() =>
                        selectAddress(
                          result,
                        )
                      }
                      className="flex w-full gap-3 border-b border-white/5 px-4 py-4 text-left transition last:border-b-0 hover:bg-white/5"
                    >
                      <MapPin
                        aria-hidden="true"
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#c7ff1a]"
                      />

                      <span>
                        <span className="block text-sm text-white">
                          {result.name}
                        </span>

                        <span className="mt-1 block text-xs text-white/75">
                          {
                            result.address
                          }
                        </span>
                      </span>
                    </button>
                  ),
                )}
              </div>
            )}
        </div>

        {selectedAddress && (
          <>
            <div className="rounded-2xl border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
              <div className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#c7ff1a] text-black">
                  <Check
                    aria-hidden="true"
                    className="h-4 w-4"
                  />
                </span>

                <div>
                  <p className="text-sm font-semibold text-white">
                    {venueT(
                      "selected.title",
                    )}
                  </p>

                  <p className="mt-1 text-xs leading-5 text-white/80">
                    {
                      selectedAddress.address
                    }
                  </p>

                  <p className="mt-1 text-xs text-white/70">
                    {venueT(
                      "selected.timezone",
                      {
                        timezone:
                          selectedAddress.timezone,
                      },
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="venueName"
                className="text-sm font-semibold text-white"
              >
                {t(
                  "fields.venue",
                )}
              </label>

              <input
                id="venueName"
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={venueName}
                onChange={(
                  event,
                ) =>
                  setVenueName(
                    event.target.value,
                  )
                }
                className={
                  inputClassName
                }
              />
            </div>

            <div>
              <label
                htmlFor="addressLine2"
                className="text-sm font-semibold text-white"
              >
                {venueT(
                  "fields.addressLine2",
                )}
              </label>

              <input
                id="addressLine2"
                name="addressLine2"
                defaultValue={
                  restoredDraft?.values.addressLine2
                }
                maxLength={200}
                placeholder={venueT(
                  "fields.addressLine2Placeholder",
                )}
                className={
                  inputClassName
                }
              />
            </div>
          </>
        )}
      </FormSection>

      <FormSection
        icon={CalendarDays}
        title={t(
          "sections.schedule.title",
        )}
        description={t(
          "sections.schedule.description",
        )}
      >
        {selectedAddress && (
          <div className="mb-6 rounded-2xl border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
            <div className="flex items-start gap-3">
              <Clock3
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-[#c7ff1a]"
              />

              <div>
                <p className="text-sm font-bold text-white">
                  {t(
                    "scheduleTimezone.title",
                  )}
                </p>

                <p className="mt-1 text-xs leading-5 text-white/80">
                  {t(
                    "scheduleTimezone.description",
                    {
                      city:
                        selectedAddress.city,

                      timezone:
                        selectedAddress.timezone,
                    },
                  )}
                </p>

                <p className="mt-2 text-xs font-semibold text-[#c7ff1a]">
                  {t(
                    "scheduleTimezone.current",
                    {
                      timezone:
                        selectedAddress.timezone,
                    },
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <DateField
            id="startsAt"
            defaultValue={
              restoredDraft?.values.startsAt
            }
            onDraftChange={
              scheduleDraftSave
            }
            label={t(
              "fields.startsAt",
            )}
            defaultTime={[21, 0]}
            error={
              dateErrors.startsAt
                ? t(`errors.${dateErrors.startsAt}`)
                : null
            }
            min={
              currentVenueDateTime
            }
            onValueChange={(value) => {
              setEventStartsAtValue(value)
              clearDateError("startsAt")
            }}
          />

          <DateField
            id="endsAt"
            defaultValue={
              restoredDraft?.values.endsAt
            }
            onDraftChange={
              scheduleDraftSave
            }
            label={t(
              "fields.endsAt",
            )}
            defaultTime={[23, 30]}
            error={
              dateErrors.endsAt
                ? t(`errors.${dateErrors.endsAt}`)
                : null
            }
            onValueChange={(value) => {
              setEventEndsAtValue(value)
              clearDateError("endsAt")
            }}
            min={
              eventStartsAtValue ||
              currentVenueDateTime
            }
          />

          <DateField
            id="salesStartAt"
            defaultValue={
              restoredDraft?.values.salesStartAt
            }
            onDraftChange={
              scheduleDraftSave
            }
            label={t(
              "fields.salesStartAt",
            )}
            defaultTime={[10, 0]}
            nowValue={
              currentVenueDateTime ||
              undefined
            }
            error={
              dateErrors.salesStartAt
                ? t(`errors.${dateErrors.salesStartAt}`)
                : null
            }
            max={
              eventStartsAtValue ||
              undefined
            }
            onValueChange={(value) => {
              setSalesStartAtValue(value)
              clearDateError("salesStartAt")
            }}
          />

          <DateField
            id="salesEndAt"
            defaultValue={
              restoredDraft?.values.salesEndAt
            }
            onDraftChange={
              scheduleDraftSave
            }
            label={t(
              "fields.salesEndAt",
            )}
            defaultTime={[23, 30]}
            // Optional: empty means sales run until the event ends, so
            // prices can keep rising during the night (Cantina item 2).
            required={false}
            hint={t(
              "fields.salesEndAtHint",
            )}
            shortcuts={[
              {
                label: t(
                  "fields.salesEndAtEventEnd",
                ),
                value:
                  eventEndsAtValue,
              },
              {
                label: t(
                  "fields.salesEndAtEventStart",
                ),
                value:
                  eventStartsAtValue,
              },
            ]}
            error={
              dateErrors.salesEndAt
                ? t(`errors.${dateErrors.salesEndAt}`)
                : null
            }
            onValueChange={() =>
              clearDateError("salesEndAt")
            }
            min={
              salesEndMinimum
            }
            max={
              eventEndsAtValue ||
              undefined
            }
          />
        </div>
      </FormSection>

      <FormSection
        icon={ImageIcon}
        title={t(
          "sections.image.title",
        )}
        description={t(
          "sections.image.description",
        )}
      >
        <div>
          <label
            htmlFor="coverImage"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.coverImage",
            )}
          </label>

          <p className="mt-1 text-xs leading-5 text-white/70">
            {t(
              "fields.coverImageHelp",
            )}
          </p>

          {coverPreviewUrl ? (
            <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0b0c0e]">
              <img
                src={
                  coverPreviewUrl
                }
                alt={t(
                  "fields.coverPreviewAlt",
                )}
                className="aspect-[16/7] w-full object-cover"
              />

              <button
                type="button"
                onClick={
                  removeCoverImage
                }
                disabled={
                  submitting
                }
                aria-label={t(
                  "actions.removeCover",
                )}
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white backdrop-blur transition hover:bg-red-500 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="border-t border-white/10 p-4">
                <p className="truncate text-sm font-semibold text-white">
                  {
                    coverFile?.name
                  }
                </p>

                <p className="mt-1 text-xs text-white/70">
                  {coverFile
                    ? (
                      coverFile.size /
                      1024 /
                      1024
                    ).toFixed(2)
                    : "0"}{" "}
                  MB
                </p>
              </div>
            </div>
          ) : (
            <label
              htmlFor="coverImage"
              className="setup-upload mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center transition hover:border-[#c7ff1a]/40 hover:bg-[#c7ff1a]/[0.03]"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#c7ff1a]/10 text-[#c7ff1a]">
                <UploadCloud className="h-6 w-6" />
              </span>

              <span className="mt-4 text-sm font-semibold text-white">
                {t(
                  "actions.chooseCover",
                )}
              </span>

              <span className="mt-2 text-xs text-white/70">
                {t(
                  "fields.coverFormats",
                )}
              </span>
            </label>
          )}

          {!coverPreviewUrl && (
            <p className="mt-3 text-xs font-semibold leading-5 text-[#45dfff]">
              {t(
                "fields.coverOptional",
              )}
            </p>
          )}

          <input
            id="coverImage"
            name="coverImage"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={
              submitting
            }
            onChange={
              handleCoverChange
            }
            className="sr-only"
          />
        </div>
      </FormSection>

      {errorCode && (
        <p className="flex items-start gap-2 text-sm font-semibold text-red-200">
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0"
          />

          {t.has(
            `errors.${errorCode}`,
          )
            ? t(
              `errors.${errorCode}`,
            )
            : t(
              "errors.unknown_error",
            )}
        </p>
      )}

      <div className="flex flex-col-reverse justify-between gap-3 border-t border-white/5 pt-6 sm:flex-row sm:items-center">
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center justify-center rounded-full border border-white/10 px-6 text-sm font-semibold text-white transition hover:bg-white/5"
        >
          {t("actions.cancel")}
        </Link>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black transition hover:bg-[#d5ff52] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <LoaderCircle
              aria-hidden="true"
              className="h-4 w-4 animate-spin"
            />
          ) : (
            <Save
              aria-hidden="true"
              className="h-4 w-4"
            />
          )}

          {submitting
            ? t(
              "actions.creating",
            )
            : t(
              "actions.create",
            )}

          {!submitting && (
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4"
            />
          )}
        </button>
      </div>
    </form>
  )
}

function FormSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Ticket
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section className="setup-panel rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8">
      <div className="mb-7 flex gap-4">
        <span className="setup-section-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#c7ff1a]/10 text-[#c7ff1a]">
          <Icon
            aria-hidden="true"
            className="h-5 w-5"
          />
        </span>

        <div>
          <h2 className="text-lg font-bold text-white">
            {title}
          </h2>

          <p className="mt-1 text-sm leading-6 text-white/75">
            {description}
          </p>
        </div>
      </div>

      <div className="space-y-5">
        {children}
      </div>
    </section>
  )
}

function DateField({
  id,
  label,
  min,
  max,
  defaultTime,
  defaultValue,
  onDraftChange,
  nowValue,
  shortcuts,
  hint,
  required = true,
  error,
  onValueChange,
}: {
  id: string
  label: string
  min?: string
  max?: string
  defaultTime?: [number, number]
  // A value brought back from the saved draft.
  defaultValue?: string
  // Saves the draft after the picker changes (it sets a hidden field).
  onDraftChange?: () => void
  nowValue?: string
  shortcuts?: {
    label: string
    value: string
  }[]
  hint?: string
  required?: boolean
  error?: string | null
  onValueChange?: (
    value: string,
  ) => void
}) {
  return (
    <DateTimePicker
      id={id}
      name={id}
      label={label}
      required={required}
      min={min || undefined}
      max={max || undefined}
      defaultTime={defaultTime}
      defaultValue={defaultValue}
      nowValue={nowValue}
      shortcuts={shortcuts}
      hint={hint}
      error={error}
      onValueChange={(value) => {
        onValueChange?.(value)
        onDraftChange?.()
      }}
    />
  )
}


function CharacterCount({
  id,
  count,
  minimum,
  maximum,
  tooShort = false,
}: {
  id: string
  count: number
  minimum: number
  maximum: number
  tooShort?: boolean
}) {
  const t =
    useTranslations(
      "CreateEventForm.characterCount",
    )

  const enough =
    count >= minimum

  const nearLimit =
    count >= maximum * 0.9

  return (
    <p
      id={id}
      aria-live="polite"
      className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold ${
        tooShort
          ? "text-red-300"
          : nearLimit
          ? "text-amber-300"
          : enough
            ? "text-[#c7ff1a]"
            : "text-white/78"
      }`}
    >
      {enough && !nearLimit && (
        <Check
          aria-hidden="true"
          className="h-3.5 w-3.5"
        />
      )}

      {tooShort && (
        <AlertCircle
          aria-hidden="true"
          className="h-3.5 w-3.5"
        />
      )}

      {tooShort
        ? t("addMore", {
          count,
          minimum,
          missing:
            minimum - count,
        })
        : nearLimit
        ? t("nearLimit", {
          count,
          maximum,
        })
        : enough
          ? t("enough", {
            count,
          })
          : t("needMore", {
            count,
            minimum,
          })}
    </p>
  )
}
