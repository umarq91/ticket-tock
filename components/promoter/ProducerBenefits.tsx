"use client"

import { ArrowRight, SlidersHorizontal, TrendingDown, Users, Zap } from "lucide-react"
import { useTranslations } from "next-intl"

const cards = [
  { key: "drops", icon: TrendingDown, style: "border-fuchsia-400/30 bg-fuchsia-400/[0.07]", ink: "text-fuchsia-300" },
  { key: "fees", icon: Zap, style: "border-[#c7ff1a]/30 bg-[#c7ff1a]/[0.07]", ink: "text-[#c7ff1a]" },
  { key: "data", icon: Users, style: "border-cyan-400/30 bg-cyan-400/[0.07]", ink: "text-cyan-300" },
  { key: "control", icon: SlidersHorizontal, style: "border-violet-400/30 bg-violet-400/[0.07]", ink: "text-violet-300" },
] as const

export function ProducerBenefits({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("ProducerBenefits")

  return (
    <section aria-label={t("eyebrow")} className={`relative isolate overflow-hidden rounded-[28px] border border-white/15 bg-[#0c1218] text-white ${compact ? "p-5 sm:p-6" : "p-4 sm:p-10 lg:p-14"}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,rgba(24,202,255,0.16),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(244,45,203,0.12),transparent_55%)]" />
      <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#c7ff1a]"><Zap aria-hidden="true" className="h-4 w-4" />{t("eyebrow")}</p>
      <h2 className={`mt-4 font-black leading-[1.06] tracking-[-0.045em] ${compact ? "text-2xl sm:text-3xl" : "max-w-4xl text-[28px] sm:text-5xl lg:text-6xl"}`}>
        {t("title")}<span className="mt-2 block text-[#c7ff1a]">{t("highlight")}</span>
      </h2>
      {!compact && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-lg">{t("description")}</p>}
      {!compact && <a href="/signup?role=promoter" className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-[#c7ff1a] px-5 py-3 text-center text-sm font-extrabold text-black hover:bg-[#dcff70] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 sm:w-auto">{t("cta")}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" /></a>}
      <div className={`mt-5 grid grid-cols-2 gap-3 ${compact ? "" : "lg:grid-cols-4"}`}>
        {cards.map(({ key, icon: Icon, style, ink }) => (
          <article key={key} className={`rounded-2xl border ${compact ? "p-3" : "p-3 sm:p-5"} ${style}`}>
            <Icon aria-hidden="true" className={`${compact ? "mb-2 h-5 w-5" : "mb-2 h-5 w-5 sm:mb-4 sm:h-6 sm:w-6"} ${ink}`} />
            <h3 className={`${compact ? "text-sm" : "text-sm sm:text-base"} font-extrabold leading-snug ${ink}`}>{t(`cards.${key}.title`)}</h3>
            {!compact && <p className="mt-2 text-[13px] leading-relaxed text-slate-300 sm:text-sm"><span className="sm:hidden">{t(`cards.${key}.short`)}</span><span className="hidden sm:inline">{t(`cards.${key}.description`)}</span></p>}
          </article>
        ))}
      </div>
      {!compact && (
        <div className="mt-5 grid items-center gap-5 rounded-2xl border border-white/10 bg-black/20 p-4 sm:p-7 lg:grid-cols-2">
          <div>
            <h3 className="text-xl font-extrabold">{t("stepsTitle")}</h3>
            <ol className="mt-5 space-y-3">
              {[0, 1, 2].map((step) => <li key={step} className="flex items-center gap-3 text-sm text-slate-200"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#c7ff1a]/10 text-xs font-bold text-[#c7ff1a]">{step + 1}</span>{t(`steps.${step}`)}</li>)}
            </ol>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">{t("example")}</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div><p className="text-xs text-slate-300">{t("start")}</p><p className="mt-1 text-3xl font-black">100%</p></div>
              <TrendingDown aria-hidden="true" className="h-9 w-9 text-fuchsia-300" />
              <div className="text-right"><p className="text-xs text-slate-300">{t("floor")}</p><p className="mt-1 text-3xl font-black text-[#c7ff1a]">70%</p></div>
            </div>
            <div aria-hidden="true" className="mt-4 grid grid-cols-5 items-end gap-2"><div className="h-12 rounded-t bg-cyan-400" /><div className="h-10 rounded-t bg-cyan-400/80" /><div className="h-8 rounded-t bg-violet-400" /><div className="h-6 rounded-t bg-fuchsia-400" /><div className="h-5 rounded-t bg-[#c7ff1a]" /></div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">{t("note")}</p>
          </div>
        </div>
      )}
      <p className="mt-5 text-xs leading-relaxed text-slate-400">{t("feeNote")}</p>
      {!compact && <div className="mt-7 flex flex-wrap items-center gap-5"><a href="/signup?role=promoter" className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full bg-[#c7ff1a] px-6 py-3 text-center text-sm font-extrabold text-black transition-colors hover:bg-[#dcff70] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">{t("cta")}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" /></a><a href="/signin" className="text-sm text-slate-300 underline underline-offset-4 hover:text-white">{t("secondary")}</a></div>}
    </section>
  )
}
