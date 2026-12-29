import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Clock3, Sparkles } from "lucide-react"
import styles from "./EventStudio.module.css"

export function EventSetupFrame({ step, title, description, children, live = false }: {
  step: 1 | 2 | 3 | 4
  // Published: setup is done, so no "Step 3 of 4"; every step shows as done.
  live?: boolean
  title: string
  description: string
  children: ReactNode
}) {
  const t = useTranslations("EventStudio")
  return (
    <main className={`${styles.studio} tt-stage`}>
      <div className={styles.container}>
        <header className={styles.hero}>
          <Clock3 aria-hidden="true" className={styles.clock} />
          <p className={styles.eyebrow}><Sparkles aria-hidden="true" size={16} />{t("eyebrow")}</p>
          <p className={styles.tagline}>{t("tagline")}</p>
          <h1>{title}</h1>
          <p className={styles.description}>{description}</p>
          <span className={styles.stepCount}>{live ? t("setupDone") : t("step", { current: step, total: 4 })}</span>
        </header>
        <nav aria-label={t("progress")} className={styles.progress}>
          <ol>
            {(["details", "tickets", "images", "review"] as const).map((key, index) => (
              <li key={key} aria-current={step === index + 1 ? "step" : undefined}
                data-state={live ? "previous" : step === index + 1 ? "current" : step > index + 1 ? "previous" : "next"}>
                <span className={styles.stepNumber}>0{index + 1}</span>
                <span>{t(key)}</span>
              </li>
            ))}
          </ol>
        </nav>
        {children}
      </div>
    </main>
  )
}
