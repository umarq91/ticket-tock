import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { AccountDataControls } from "@/components/account/AccountDataControls"
import { AccountSectionNav } from "@/components/account/AccountSectionNav"
import { PasswordRow, ProfileForm } from "@/components/account/AccountSettings"
import { EmailVerificationButton } from "@/components/account/EmailVerificationButton"
import { SignOutEverywhereButton } from "@/components/account/SignOutEverywhereButton"
import { TockCreditCard } from "@/components/account/TockCreditCard"
import { PushNotificationControl } from "@/components/pwa/PushNotificationControl"
import { ActionTicket } from "@/components/ui/ActionTicket"
import { DetailsGroup, DetailsRow, Page, PageHeader } from "@/components/ui/Page"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import {
  PRICE_DROP_GUARANTEE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
} from "@/lib/features"
import { getTockCreditBalance } from "@/lib/pricing/priceDropGuarantee"
import { getLastTockCreditUse } from "@/lib/pricing/tockCreditSpending"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AccountPage")

  return {
    title: t("metadataTitle"),
    description: t("metadataDescription"),
    robots: { index: false, follow: false },
  }
}

export default async function AccountPage() {
  const [user, t, ui, accountT] = await Promise.all([
    requireCurrentUser(),
    getTranslations("AccountPage"),
    getTranslations("UiAccount"),
    getTranslations("MobileAccount"),
  ])

  // TockCredit from the price-drop guarantee. Shown while the guarantee is
  // on, or whenever there is credit to show.
  const tockCredit = await getTockCreditBalance(user.id).catch(() => [])
  const tockCreditLastUsedAt = await getLastTockCreditUse(user.id).catch(() => null)

  const roleLabel =
    user.role === "promoter"
      ? accountT("roles.promoter")
      : user.role === "rep"
        ? accountT("roles.rep")
        : user.role === "admin"
          ? accountT("roles.admin")
          : accountT("roles.customer")

  const emailVerified = Boolean(user.emailVerified)

  return (
    <Page>
      <PageHeader
        title={t("title")}
        meta={<>
          <span className="tt-chip">{accountT("status.accountType")}: {roleLabel}</span>
          <span className="tt-chip" data-tone={emailVerified ? "lime" : "warning"}>
            <span aria-hidden className="tt-dot" />
            {accountT("status.email")}: {emailVerified ? accountT("status.verified") : accountT("status.notVerified")}
          </span>
        </>}
      />

      {!emailVerified && (
        <div className="mb-10">
          <ActionTicket
            id="verify-email"
            title={ui("profile.verifyTitle")}
            body={PRIMARY_TICKETING_ENABLED
              ? accountT("status.verificationRequired")
              : ui("profile.verifyBody", { email: user.email })}
          >
            <EmailVerificationButton onTicket />
          </ActionTicket>
        </div>
      )}

      <AccountSectionNav
        label={ui("nav.label")}
        sections={[
          { id: "profile", label: ui("nav.profile") },
          { id: "security", label: ui("nav.security") },
          { id: "notifications", label: ui("nav.notifications") },
          { id: "privacy", label: ui("nav.privacy") },
        ]}
      />

      {((PRIMARY_TICKETING_ENABLED && PRICE_DROP_GUARANTEE_ENABLED) || tockCredit.length > 0) && (
        <TockCreditCard balances={tockCredit} lastUsedAt={tockCreditLastUsedAt} />
      )}

      <ProfileForm initialName={user.name} email={user.email} />

      <DetailsGroup className="mt-10">
        <PushNotificationControl />
        <div id="security" className="scroll-mt-28">
          <PasswordRow />
        </div>
        <DetailsRow title={ui("security.signOutTitle")}>
          <p className="mb-4 max-w-2xl">{ui("security.signOutDescription")}</p>
          <SignOutEverywhereButton />
        </DetailsRow>
        <AccountDataControls />
      </DetailsGroup>
    </Page>
  )
}
