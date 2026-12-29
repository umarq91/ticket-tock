import type { ReactNode } from "react"

import { Page, PageHeader } from "@/components/ui/Page"

/** Every page for getting in: a title, at most one sentence, and the form. */
export function AuthFrame({ title, description, children }: {
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <Page width="narrow">
      <div className="mx-auto max-w-md sm:pt-6">
        <PageHeader title={title} description={description} />
        {children}
      </div>
    </Page>
  )
}
