import Link from "next/link"
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  FileText,
  Mail,
} from "lucide-react"
import {
  getTranslations,
} from "next-intl/server"

import { LegalTocDesktop, LegalTocMobile } from "@/components/legal/LegalToc"
import { Expandable } from "@/components/motion"
import {
  getLegalDocumentPath,
} from "@/lib/legal/getLegalDocument"
import {
  LEGAL_DOCUMENT_KEYS,
  type LegalDocumentContent,
  type LegalDocumentKey,
} from "@/types/legal"

interface LegalDocumentPageProps {
  document:
    LegalDocumentContent

  /** Marks this document in the list of other documents. */
  documentKey?: LegalDocumentKey
}

export async function LegalDocumentPage({
  document,
  documentKey,
}: LegalDocumentPageProps) {
  const [t, ui] = await Promise.all([
    getTranslations("LegalPage"),
    getTranslations("UiShell.legal"),
  ])

  // Sections without their own anchor get a numbered one, so the contents can link to them.
  const sections = document.sections.map((section, index) => ({
    ...section,
    anchor: section.id ?? `section-${index + 1}`,
  }))
  const toc = sections.map(section => ({ id: section.anchor, title: section.title }))

  const sectionCount = ui("sections", { count: sections.length })

  const documentLinks = LEGAL_DOCUMENT_KEYS.map(key => (
    <Link
      key={key}
      href={getLegalDocumentPath(key)}
      aria-current={key === documentKey ? "page" : undefined}
      className="flex min-h-11 items-center py-2 text-sm text-white/80 transition-colors hover:text-lime aria-[current=page]:font-semibold aria-[current=page]:text-lime"
    >
      {t(`documents.${key}`)}
    </Link>
  ))

  const questions = (
    <div className="border-t border-line pt-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-white">
        <Mail aria-hidden="true" className="size-4 text-lime" />
        {t("questionsTitle")}
      </p>
      <p className="mt-2 text-xs leading-5 text-muted">
        {t("questionsDescription")}
      </p>
      <a
        href="mailto:legal@tickettock.app"
        className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-lime"
      >
        legal@tickettock.app
      </a>
    </div>
  )

  return (
    <main id="top" className="min-h-[calc(100vh-4rem)] bg-background">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Link
          href="/"
          className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/78 transition hover:text-lime"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 motion-reduce:transition-none" />

          {t("returnHome")}
        </Link>

        <header className="mt-6 border-b border-line pb-6">
          <h1 className="tt-display text-4xl leading-tight text-white sm:text-5xl">
            {document.title}
          </h1>

          <p className="mt-5 max-w-[68ch] text-base leading-7 text-white/80">
            {
              document.description
            }
          </p>

          <ul className="mt-6 flex flex-wrap gap-2">
            <li className="tt-chip tt-mono">
              {t(
                "effectiveDate",
                {
                  date:
                    document.effectiveDate,
                },
              )}
            </li>
            <li className="tt-chip tt-mono">
              {t("version", {
                version:
                  document.version,
              })}
            </li>
          </ul>
        </header>

        <div className="mt-8 grid gap-10 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16">
          <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
            <LegalTocDesktop sections={toc} title={ui("onThisPage")} />

            <div className="mt-6 border-t border-line">
              <Expandable
                summary={
                  <span className="flex items-center gap-2 text-sm font-semibold text-white">
                    <FileText aria-hidden="true" className="size-4 text-lime" />
                    {t("navigationTitle")}
                  </span>
                }
                summaryClassName="min-h-11"
              >
                <nav aria-label={t("navigationLabel")} className="divide-y divide-line pb-2">
                  {documentLinks}
                </nav>
              </Expandable>
            </div>

            <div className="mt-2">{questions}</div>
          </aside>

          <article className="min-w-0 wrap-anywhere">
            <div className="mb-8 lg:hidden">
              <LegalTocMobile sections={toc} title={ui("jumpTo")} meta={sectionCount} />
            </div>

            <div className="max-w-[68ch] space-y-12">
              {sections.map(
                (
                  section,
                  index,
                ) => (
                  <section
                    key={`${index}-${section.title}`}
                    id={section.anchor}
                    className="scroll-mt-28"
                  >
                    <h2 className="flex items-baseline gap-3 text-xl font-bold text-white sm:text-2xl">
                      <span aria-hidden="true" className="tt-mono shrink-0 text-sm font-normal text-lime">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span>{section.title}</span>
                    </h2>

                    {section.paragraphs && (
                      <div className="mt-4 space-y-4">
                        {section.paragraphs.map(
                          (
                            paragraph,
                            paragraphIndex,
                          ) => (
                            <p
                              key={
                                paragraphIndex
                              }
                              className="text-base leading-7 text-white/80"
                            >
                              {
                                paragraph
                              }
                            </p>
                          ),
                        )}
                      </div>
                    )}

                    {section.bullets && (
                      <ul className="mt-5 list-disc space-y-3 pl-5 marker:text-lime">
                        {section.bullets.map(
                          (
                            bullet,
                            bulletIndex,
                          ) => (
                            <li
                              key={
                                bulletIndex
                              }
                              className="pl-1 text-base leading-7 text-white/80"
                            >
                              <span>
                                {
                                  bullet
                                }
                              </span>
                            </li>
                          ),
                        )}
                      </ul>
                    )}

                    {section.important && (
                      <div className="mt-5 flex gap-3 rounded-md border border-warning/30 bg-warning/[0.06] p-4">
                        <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />

                        <p className="text-sm leading-6 text-white/90">
                          {
                            section.important
                          }
                        </p>
                      </div>
                    )}
                  </section>
                ),
              )}
            </div>

            <a
              href="#top"
              className="group mt-12 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-lime"
            >
              <ArrowUp aria-hidden="true" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
              {ui("backToTop")}
            </a>

            <footer className="mt-8 max-w-[68ch] border-t border-line pt-8">
              <p className="text-sm font-semibold text-white">
                {t(
                  "companyName",
                )}
              </p>

              <p className="mt-2 text-xs leading-6 text-white/70">
                {t(
                  "companyDetails",
                )}
              </p>

              <div className="mt-4 flex flex-col text-xs">
                <a
                  href="mailto:support@tickettock.app"
                  className="inline-flex min-h-9 w-fit items-center text-lime"
                >
                  support@tickettock.app
                </a>

                <a
                  href="mailto:privacy@tickettock.app"
                  className="inline-flex min-h-9 w-fit items-center text-lime"
                >
                  privacy@tickettock.app
                </a>

                <a
                  href="mailto:legal@tickettock.app"
                  className="inline-flex min-h-9 w-fit items-center text-lime"
                >
                  legal@tickettock.app
                </a>
              </div>
            </footer>

            <div className="mt-10 lg:hidden">
              <p className="text-xs font-bold tracking-wider text-muted uppercase">{ui("otherDocuments")}</p>
              <nav aria-label={t("navigationLabel")} className="mt-2 divide-y divide-line">
                {documentLinks}
              </nav>
              <div className="mt-6">{questions}</div>
            </div>
          </article>
        </div>
      </div>
    </main>
  )
}
