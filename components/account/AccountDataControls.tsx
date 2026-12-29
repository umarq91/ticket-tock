"use client"

import {
  Download,
  LoaderCircle,
  Trash2,
} from "lucide-react"

import {
  useState,
} from "react"

import {
  signOut,
} from "next-auth/react"

import {
  useTranslations,
} from "next-intl"

import { HoldToConfirm, ProgressButton } from "@/components/motion"
import { DetailsRow } from "@/components/ui/Page"

interface ApiResponse {
  success: boolean
  message?: string
}

export function AccountDataControls() {
  const t =
    useTranslations(
      "MobileAccount",
    )
  const ui = useTranslations("UiAccount")

  const [
    downloading,
    setDownloading,
  ] = useState(false)

  const [
    deleting,
    setDeleting,
  ] = useState(false)

  const [
    confirmation,
    setConfirmation,
  ] = useState("")

  const [
    downloadError,
    setDownloadError,
  ] = useState("")

  const [
    deleteError,
    setDeleteError,
  ] = useState("")

  async function downloadData() {
    setDownloadError("")
    setDownloading(true)

    try {
      const response =
        await fetch(
          "/api/account/export",
          {
            method:
              "GET",

            cache:
              "no-store",
          },
        )

      if (!response.ok) {
        if (
          response.status ===
          401
        ) {
          throw new Error(
            t(
              "sessionExpired",
            ),
          )
        }

        throw new Error(
          t(
            "data.downloadFailed",
          ),
        )
      }

      const blob =
        await response.blob()

      const url =
        URL.createObjectURL(
          blob,
        )

      const disposition =
        response.headers.get(
          "Content-Disposition",
        )

      const match =
        disposition?.match(
          /filename="([^"]+)"/,
        )

      const filename =
        match?.[1] ??
        "tickettock-data.zip"

      const anchor =
        document.createElement(
          "a",
        )

      anchor.href =
        url

      anchor.download =
        filename

      document.body.appendChild(
        anchor,
      )

      anchor.click()

      anchor.remove()

      URL.revokeObjectURL(
        url,
      )
    } catch (error) {
      setDownloadError(
        error instanceof
          Error
          ? error.message
          : t(
              "data.downloadFailed",
            ),
      )
    } finally {
      setDownloading(
        false,
      )
    }
  }

  async function deleteAccount() {
    if (
      confirmation.trim() !==
      "DELETE"
    ) {
      setDeleteError(
        t(
          "deletion.confirmRequired",
        ),
      )

      return
    }

    setDeleteError("")
    setDeleting(true)

    try {
      const response =
        await fetch(
          "/api/account/delete",
          {
            method:
              "DELETE",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                confirmation:
                  confirmation.trim(),
              }),
          },
        )

      const data =
        (await response
          .json()
          .catch(
            () => null,
          )) as
          | ApiResponse
          | null

      if (
        !response.ok ||
        !data?.success
      ) {
        if (
          response.status ===
          401
        ) {
          throw new Error(
            t(
              "sessionExpired",
            ),
          )
        }

        throw new Error(
          t(
            "deletion.deleteFailed",
          ),
        )
      }

      await signOut({
        redirectTo:
          "/signin?reason=account-deleted",
      })
    } catch (error) {
      setDeleteError(
        error instanceof
          Error
          ? error.message
          : t(
              "deletion.deleteFailed",
            ),
      )

      setDeleting(
        false,
      )
    }
  }

  return (
    <>
      <div id="privacy" className="scroll-mt-28">
        <DetailsRow title={t("data.download")}>
          <div className="max-w-2xl">
            <p>{t("data.description")}</p>
            <p className="mt-4 font-semibold text-white">{ui("privacy.includedTitle")}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-lime">
              <li>{ui("privacy.included1")}</li>
              <li>{ui("privacy.included2")}</li>
              <li>{ui("privacy.included3")}</li>
            </ul>
            <ProgressButton
              type="button"
              variant="secondary"
              onClick={downloadData}
              disabled={deleting}
              state={downloading ? "loading" : "idle"}
              loadingLabel={t("data.downloading")}
              className="mt-5"
            >
              <Download aria-hidden className="h-4 w-4" />
              {t("data.download")}
            </ProgressButton>
            <ErrorText>{downloadError}</ErrorText>
          </div>
        </DetailsRow>
      </div>

      <div id="delete-account" className="scroll-mt-28">
        <DetailsRow title={t("deletion.title")}>
          <div className="max-w-2xl">
            <p className="text-white">{t("deletion.description")}</p>
            <p className="mt-4 font-semibold text-white">{ui("deletion.whatTitle")}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-danger">
              <li>{ui("deletion.what1")}</li>
              <li>{ui("deletion.what2")}</li>
              <li>{ui("deletion.what3")}</li>
            </ul>

            <label htmlFor="delete-confirmation" className="mt-6 block font-semibold text-white">
              {t("deletion.confirmRequired")}
            </label>
            <input
              id="delete-confirmation"
              type="text"
              value={confirmation}
              onChange={event => setConfirmation(event.target.value)}
              autoComplete="off"
              className="tt-field tt-mono mt-2 block max-w-sm"
            />

            <HoldToConfirm
              onConfirm={() => void deleteAccount()}
              disabled={deleting || downloading || confirmation.trim() !== "DELETE"}
              holdingLabel={ui("deletion.holding")}
              doneLabel={t("deletion.deleting")}
              duration={1600}
              className="mt-4 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="inline-flex items-center gap-2 text-danger">
                {deleting ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Trash2 aria-hidden className="h-4 w-4" />}
                {deleting ? t("deletion.deleting") : ui("deletion.holdToDelete")}
              </span>
            </HoldToConfirm>
            <ErrorText>{deleteError}</ErrorText>
          </div>
        </DetailsRow>
      </div>
    </>
  )
}

function ErrorText({ children }: { children: string }) {
  return children ? <p role="alert" className="tt-handoff mt-4 text-sm text-danger">{children}</p> : null
}
