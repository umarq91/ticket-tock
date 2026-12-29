"use client"

import { X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, type ReactNode } from "react"

import styles from "./DateTimePicker.module.css"

/**
 * The window a date is picked in: centred on a computer, a sheet from the
 * bottom on a phone. A native modal, so focus, Escape and returning to the
 * field are the browser's job. Render it only while it is open.
 */
export function PickerDialog({ title, size = "dateTime", onClose, children }: {
  title: string
  size?: "date" | "dateTime"
  onClose: () => void
  children: ReactNode
}) {
  const t = useTranslations("DateTimePicker")
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('[role="grid"] [tabindex="0"]')?.focus({ preventScroll: true })
  }, [])

  return (
    <dialog ref={ref} aria-label={title} data-size={size} className={styles.dialog} onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="p-4 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 font-bold text-white">{title}</h2>
          <button type="button" aria-label={t("close")} className={`${styles.arrow} -mr-2 shrink-0`} onClick={() => ref.current?.close()}>
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
