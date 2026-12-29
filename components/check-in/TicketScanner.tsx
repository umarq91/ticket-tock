// components/check-in/TicketScanner.tsx

"use client"

import {
  BrowserQRCodeReader,
  type IScannerControls,
} from "@zxing/browser"
import {
  Camera,
  CheckCircle2,
  LoaderCircle,
  RotateCcw,
  ScanLine,
  TriangleAlert,
  XCircle,
} from "lucide-react"
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { ticketActionClass } from "@/components/ui/ActionTicket"
import { DetailsGroup, DetailsRow } from "@/components/ui/Page"

interface CheckInResponse {
  ok: boolean

  data?: {
    ticket: {
      publicId: string
      checkedInAt: string
      eventTitle:
        | string
        | null
      tierName:
        | string
        | null
      venueName: string
      city: string
    }
  }

  error?: {
    code?: string
    details?: {
      checkedInAt?: string
    }
  }
}

type ScannerResult =
  | {
      type: "success"
      ticket:
        NonNullable<
          CheckInResponse["data"]
        >["ticket"]
    }
  | {
      type: "error"
      code: string
    }
  | null

export function TicketScanner() {
  const t =
    useTranslations(
      "TicketScanner",
    )

  const videoRef =
    useRef<HTMLVideoElement>(
      null,
    )

  const controlsRef =
    useRef<
      IScannerControls | null
    >(null)

  const processingRef =
    useRef(false)

  const [
    scanning,
    setScanning,
  ] = useState(false)

  const [
    processing,
    setProcessing,
  ] = useState(false)

  const [
    result,
    setResult,
  ] = useState<
    ScannerResult
  >(null)

  const [
    manualToken,
    setManualToken,
  ] = useState("")

  function stopScanner() {
    controlsRef.current?.stop()
    controlsRef.current =
      null

    setScanning(false)
  }

  async function validateToken(
    token: string,
  ) {
    if (
      processingRef.current
    ) {
      return
    }

    processingRef.current =
      true

    setProcessing(true)
    setResult(null)
    stopScanner()

    try {
      const response =
        await fetch(
          "/api/promoter/check-in",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              token:
                token.trim(),
            }),
          },
        )

      const data =
        (await response.json()) as
          CheckInResponse

      if (
        response.ok &&
        data.ok &&
        data.data?.ticket
      ) {
        setResult({
          type: "success",
          ticket:
            data.data.ticket,
        })

        setManualToken("")
      } else {
        setResult({
          type: "error",
          code:
            data.error?.code ??
            "unknown_error",
        })
      }
    } catch {
      setResult({
        type: "error",
        code:
          "network_error",
      })
    } finally {
      processingRef.current =
        false

      setProcessing(false)
    }
  }

  async function startScanner() {
    setResult(null)
    stopScanner()

    if (!videoRef.current) {
      return
    }

    try {
      const reader =
        new BrowserQRCodeReader(
          undefined,
          {
            delayBetweenScanAttempts:
              250,

            delayBetweenScanSuccess:
              1000,
          },
        )

      const controls =
        await reader.decodeFromConstraints(
          {
            video: {
              facingMode: {
                ideal:
                  "environment",
              },
            },
          },

          videoRef.current,

          (scanResult) => {
            if (scanResult) {
              void validateToken(
                scanResult.getText(),
              )
            }
          },
        )

      controlsRef.current =
        controls

      setScanning(true)
    } catch (error) {
      console.error(
        "Camera error:",
        error,
      )

      setResult({
        type: "error",
        code:
          "camera_unavailable",
      })
    }
  }

  useEffect(() => {
    return () => {
      controlsRef.current?.stop()
    }
  }, [])

  function submitManualToken(
    event: FormEvent,
  ) {
    event.preventDefault()

    if (
      manualToken.trim()
    ) {
      void validateToken(
        manualToken,
      )
    }
  }

  function scanAnother() {
    setResult(null)
    void startScanner()
  }

  const cameraBlocked = result?.type === "error" && result.code === "camera_unavailable"

  // No answer about the ticket itself, so don't call it "not accepted".
  const notChecked = cameraBlocked || (result?.type === "error" && result.code === "network_error")

  // Used at the door, on a phone, in the dark: one big button at a time and an
  // answer that can be read at arm's length.
  return (
    <div className="space-y-4">
      {result?.type === "success" && (
        <div role="status" className="rounded-[14px] bg-lime p-6 text-center text-background sm:p-10">
          <CheckCircle2 aria-hidden className="mx-auto size-20" />
          <h2 className="tt-display mt-4 text-4xl leading-tight">{t("success.title")}</h2>
          <p className="mt-3 text-xl font-bold">{result.ticket.eventTitle ?? t("success.unknownEvent")}</p>
          <p className="mt-1 text-lg font-semibold">{result.ticket.tierName ?? t("success.unknownTier")}</p>
          <p className="tt-mono mt-3 break-all text-sm">{result.ticket.publicId}</p>
          <button
            type="button"
            onClick={scanAnother}
            className={`tt-secondary mt-6 focus-visible:outline-background ${ticketActionClass}`}
          >
            <ScanLine aria-hidden className="size-6" />{t("actions.scanAnother")}
          </button>
        </div>
      )}

      {result?.type === "error" && (
        <div role="alert" className={`rounded-[14px] border-2 p-6 text-center sm:p-10 ${notChecked ? "border-warning bg-warning/10" : "border-danger bg-danger/10"}`}>
          {notChecked
            ? <TriangleAlert aria-hidden className="mx-auto size-20 text-warning" />
            : <>
              <XCircle aria-hidden className="mx-auto size-20 text-danger" />
              <h2 className="tt-display mt-4 text-4xl leading-tight text-white">{t("error.title")}</h2>
            </>}
          <p className="mx-auto mt-3 max-w-md text-lg font-semibold leading-7 text-white">
            {t.has(`errors.${result.code}`) ? t(`errors.${result.code}`) : t("errors.unknown_error")}
          </p>
          <button type="button" onClick={scanAnother} className="tt-primary mt-6 min-h-14 w-full text-lg">
            <RotateCcw aria-hidden className="size-6" />{t("actions.tryAgain")}
          </button>
        </div>
      )}

      {!result && (
        <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
          <div className={`relative aspect-square sm:aspect-[16/9] ${scanning || processing ? "bg-black" : ""}`}>
            <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />

            {!scanning && !processing && (
              <button
                type="button"
                onClick={() => void startScanner()}
                className="group absolute inset-0 flex flex-col items-center justify-center gap-6 p-6 focus-visible:-outline-offset-4"
              >
                <Camera aria-hidden className="size-16 text-lime" />
                <span className="tt-primary min-h-14 w-full max-w-sm text-lg group-hover:bg-[#d6ff55]">
                  <ScanLine aria-hidden className="size-6" />{t("actions.startCamera")}
                </span>
              </button>
            )}

            {scanning && (
              <div className="pointer-events-none absolute inset-8 rounded-md border-2 border-lime/70">
                <span className="absolute left-1/2 top-1/2 h-0.5 w-4/5 -translate-x-1/2 bg-lime" />
              </div>
            )}

            {processing && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                <LoaderCircle aria-hidden className="size-14 animate-spin text-lime" />
              </div>
            )}
          </div>

          <p className="border-t border-line px-5 py-4 text-center text-sm text-muted">{t("cameraInstructions")}</p>
        </div>
      )}

      {/* The way in when the camera can't be used, so it opens by itself then. */}
      {(!result || cameraBlocked) && (
        <DetailsGroup>
          <DetailsRow key={String(cameraBlocked)} defaultOpen={cameraBlocked} title={t("manual.title")}>
            <form onSubmit={submitManualToken}>
              <label htmlFor="manual-ticket-token">{t("manual.description")}</label>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <input
                  id="manual-ticket-token"
                  value={manualToken}
                  onChange={(event) => setManualToken(event.target.value)}
                  placeholder={t("manual.placeholder")}
                  autoComplete="off"
                  className="tt-field flex-1"
                />
                <button type="submit" disabled={processing || !manualToken.trim()} className="tt-secondary shrink-0">
                  {t("actions.validate")}
                </button>
              </div>
            </form>
          </DetailsRow>
        </DetailsGroup>
      )}
    </div>
  )
}
