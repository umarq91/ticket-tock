import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, BadgeCheck, Check, Clock3, Mail, Settings } from "lucide-react"
import { EmailVerificationButton } from "./EmailVerificationButton"

export function VerificationWelcome({
  name,
  email,
  isPromoter,
}: {
  name: string
  email: string
  isPromoter: boolean
}) {
  const t = useTranslations("Dashboard.emailVerification")
  const steps = [t("stepAccount"), t("stepEmail"), t("stepReady")]

  return (
    <section className="mx-auto max-w-5xl">
      <div className="relative isolate overflow-hidden border-y border-line py-9 sm:py-12">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] text-lime">
          <BadgeCheck aria-hidden="true" className="h-5 w-5" />
          {t("accountCreated")}
        </p>
        <h1 className="tt-display mt-3 text-5xl leading-tight text-white sm:text-6xl">
          {t("greeting", { name })}
        </h1>
        <p className="mt-3 max-w-2xl text-2xl font-bold tracking-tight text-lime sm:text-3xl">
          {t(isPromoter ? "promoterHeadline" : "customerHeadline")}
        </p>
        <p className="mt-4 flex items-center gap-2 text-sm font-medium text-white/85">
          <Clock3 aria-hidden="true" className="h-5 w-5 shrink-0 text-lime" />
          {t("oneMoreStep")}
        </p>
      </div>

      <ol aria-label={t("progressLabel")} className="my-6 grid grid-cols-3 gap-2 sm:gap-4">
        {steps.map((step, index) => (
          <li key={step} aria-current={index === 1 ? "step" : undefined}
            className={`flex min-w-0 flex-col gap-2 wrap-anywhere border-b-2 py-3 text-xs font-semibold sm:flex-row sm:items-center sm:text-sm ${index === 1 ? "border-lime text-lime" : "border-line text-white/80"}`}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-current">
              {index === 0 ? <Check aria-hidden="true" className="h-4 w-4" /> : index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <div className="border-t border-line py-7">
        <div className="flex flex-col gap-5 sm:flex-row">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-lime/30 bg-lime/10 text-lime">
            <Mail aria-hidden="true" className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold text-white">{t("title")}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{t("sentTo")}</p>
            <p className="mt-2 break-all text-base font-semibold text-lime">{email}</p>
            <p className="mt-4 max-w-xl text-sm leading-6 text-white/80">{t("verifyNext")}</p>
            <EmailVerificationButton />
            <p className="mt-4 max-w-xl text-xs leading-5 text-white/60">{t("spamNotice")}</p>
          </div>
        </div>
        <div className="mt-7 flex flex-col gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/account" className="inline-flex items-center gap-2 text-sm font-semibold text-white/80 hover:text-white">
            <Settings aria-hidden="true" className="h-4 w-4" />{t("accountDetails")}
          </Link>
          <Link href="/signin" className="inline-flex items-center gap-2 text-sm font-semibold text-lime hover:text-[#d5ff52]">
            {t("returnToSignIn")}<ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}
