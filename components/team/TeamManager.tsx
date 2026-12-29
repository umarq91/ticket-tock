"use client"

// The Team page (Cantina build list item 6): name the team, invite people
// with a role, adjust each person's switches, remove them, and see who did
// what. Everything is checked again on the server.

import {
  CalendarPlus,
  Check,
  Copy,
  History,
  LoaderCircle,
  Mail,
  Pencil,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import { Collapse, HoldToConfirm, ShowMore, TabPill, Toggle } from "@/components/motion"

import {
  ROLE_PRESETS,
  TEAM_PERMISSIONS,
  TEAM_ROLES,
  type TeamPermission,
  type TeamRole,
} from "@/lib/team/permissions"

interface MemberView {
  id: string
  email: string
  name: string | null
  role: TeamRole
  permissions: TeamPermission[]
  status: "invited" | "active"
  inviteExpired: boolean
}

interface ActivityView {
  id: string
  actor: string
  action: string
  detail: string | null
  createdAt: string
}

interface ApiResult {
  ok: boolean
  data?: {
    inviteUrl?: string
    emailed?: boolean
    name?: string
  }
  error?: {
    code?: string
  }
}

const inputClassName =
  "tt-field mt-2"

export function TeamManager({
  initialName,
  members: initialMembers,
  activity,
  grantable,
}: {
  initialName: string
  members: MemberView[]
  activity: ActivityView[]
  // Permissions this person may hand out (all for the owner).
  grantable: TeamPermission[]
}) {
  const t =
    useTranslations("TeamPage")


  const router =
    useRouter()

  const [name, setName] =
    useState(initialName)

  const [nameStatus, setNameStatus] =
    useState<"idle" | "saving" | "saved">("idle")

  const [email, setEmail] =
    useState("")

  const [inviteeName, setInviteeName] =
    useState("")

  const [role, setRole] =
    useState<TeamRole>("marketing")

  const [permissions, setPermissions] =
    useState<TeamPermission[]>(
      ROLE_PRESETS.marketing,
    )

  const [customize, setCustomize] =
    useState(false)

  const [sending, setSending] =
    useState(false)

  const [inviteResult, setInviteResult] =
    useState<{
      email: string
      url: string
      emailed: boolean
    } | null>(null)

  const [error, setError] =
    useState<string | null>(null)

  function errorText(
    code: string | undefined,
  ) {
    return code &&
      t.has(`errors.${code}`)
      ? t(`errors.${code}`)
      : t("errors.generic")
  }

  async function call(
    url: string,
    method: string,
    body?: unknown,
  ): Promise<ApiResult> {
    try {
      const response =
        await fetch(url, {
          method,
          headers: {
            "Content-Type":
              "application/json",
          },
          body:
            body === undefined
              ? undefined
              : JSON.stringify(body),
        })

      return (await response.json()) as ApiResult
    } catch {
      return {
        ok: false,
      }
    }
  }

  async function saveName() {
    setNameStatus("saving")
    setError(null)

    const result =
      await call(
        "/api/promoter/team",
        "PATCH",
        {
          name,
        },
      )

    if (!result.ok) {
      setError(
        errorText(result.error?.code),
      )
      setNameStatus("idle")
      return
    }

    setNameStatus("saved")
    router.refresh()
  }

  function pickRole(
    next: TeamRole,
  ) {
    setRole(next)
    setPermissions(
      ROLE_PRESETS[next].filter(
        (permission) =>
          grantable.includes(permission),
      ),
    )
  }

  async function sendInvite() {
    setSending(true)
    setError(null)
    setInviteResult(null)

    const result =
      await call(
        "/api/promoter/team/members",
        "POST",
        {
          email,
          name:
            inviteeName || undefined,
          role,
          permissions,
        },
      )

    setSending(false)

    if (!result.ok) {
      setError(
        errorText(result.error?.code),
      )
      return
    }

    setInviteResult({
      email,
      url:
        result.data?.inviteUrl ?? "",
      emailed:
        result.data?.emailed !== false,
    })
    setEmail("")
    setInviteeName("")
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {error && (
        <p
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/[0.06] p-4 text-sm font-semibold text-danger"
        >
          {error}
        </p>
      )}

      <section className="tt-card p-6">
        <label
          htmlFor="team-name"
          className="text-sm font-bold text-white"
        >
          {t("nameLabel")}
        </label>

        <div className="mt-1 flex flex-col gap-3 sm:flex-row">
          <input
            id="team-name"
            value={name}
            maxLength={80}
            placeholder={t("namePlaceholder")}
            onChange={(event) => {
              setName(event.target.value)
              setNameStatus("idle")
            }}
            className={inputClassName}
          />

          <button
            type="button"
            disabled={
              nameStatus === "saving" ||
              name.trim().length < 2
            }
            onClick={() =>
              void saveName()
            }
            className="tt-secondary mt-2 shrink-0 gap-2 disabled:opacity-40"
          >
            {nameStatus === "saved" ? (
              <>
                <Check className="h-4 w-4" />
                {t("nameSaved")}
              </>
            ) : (
              t("saveName")
            )}
          </button>
        </div>
      </section>

      <section className="tt-card !border-lime/40 p-6">
        <h2 className="flex items-center gap-2 text-lg font-black text-white">
          <UserPlus className="h-5 w-5 text-[#c7ff1a]" />
          {t("invite.title")}
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-bold text-white">
            {t("invite.email")}
            <input
              type="email"
              value={email}
              autoComplete="off"
              onChange={(event) =>
                setEmail(event.target.value)
              }
              className={inputClassName}
            />
          </label>

          <label className="text-sm font-bold text-white">
            {t("invite.name")}
            <input
              value={inviteeName}
              maxLength={120}
              onChange={(event) =>
                setInviteeName(event.target.value)
              }
              className={inputClassName}
            />
          </label>
        </div>

        <p className="mt-5 text-sm font-bold text-white">
          {t("invite.role")}
        </p>

        <div
          role="radiogroup"
          aria-label={t("invite.role")}
          className="mt-2 grid gap-2 sm:grid-cols-2"
        >
          {TEAM_ROLES.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={role === option}
              onClick={() =>
                pickRole(option)
              }
              className={`rounded-md border p-4 text-left transition active:scale-[.99] ${
                role === option
                  ? "border-[#c7ff1a] bg-[#c7ff1a]/10"
                  : "border-line hover:border-white/30"
              }`}
            >
              <span className={`block text-sm font-black ${
                role === option
                  ? "text-[#c7ff1a]"
                  : "text-white"
              }`}
              >
                {t(`roles.${option}.name`)}
              </span>
              <span className="mt-1 block text-xs leading-5 text-white/75">
                {t(`roles.${option}.description`)}
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            setCustomize(!customize)
          }
          aria-expanded={customize}
          className={`mr-3 mt-5 inline-flex min-h-10 items-center gap-2 rounded-md border px-4 text-sm font-black transition active:scale-[.98] ${
            customize
              ? "border-lime bg-lime/10 text-lime"
              : "border-line text-white hover:border-white/40"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          {t("invite.customize")}
        </button>

        <Collapse open={customize}>
          <PermissionSwitches
            value={permissions}
            grantable={grantable}
            onChange={setPermissions}
          />
        </Collapse>

        <button
          type="button"
          disabled={
            sending ||
            !email.includes("@")
          }
          onClick={() =>
            void sendInvite()
          }
          className="tt-primary mt-6 flex w-full gap-2 disabled:opacity-40 sm:inline-flex sm:w-auto"
        >
          {sending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Mail className="h-4 w-4" />
          )}
          {t("invite.send")}
        </button>

        {inviteResult && (
          <InviteLinkBox
            message={
              inviteResult.emailed
                ? t("invite.sent", {
                  email: inviteResult.email,
                })
                : t("invite.notEmailed")
            }
            url={inviteResult.url}
          />
        )}
      </section>

      <section className="tt-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-black text-white">
          <Users aria-hidden className="h-5 w-5 text-lime" />
          {t("members.title")}
        </h2>

        {initialMembers.length === 0 ? (
          <p className="mt-3 text-sm text-white/70">
            {t("members.empty")}
          </p>
        ) : (
          <ShowMore as="ul" limit={8} className="mt-4 space-y-3">
            {initialMembers.map((member) => (
              <MemberRow
                key={member.id}
                member={member}
                grantable={grantable}
                call={call}
                errorText={errorText}
                onError={setError}
              />
            ))}
          </ShowMore>
        )}
      </section>

      <section className="tt-card p-6">
        <h2 className="flex items-center gap-2 text-lg font-black text-white">
          <History aria-hidden className="h-5 w-5 text-lime" />
          {t("activity.title")}
        </h2>

        {activity.length === 0 ? (
          <p className="mt-3 text-base text-white/80">
            {t("activity.empty")}
          </p>
        ) : (
          <ShowMore as="ul" limit={6} className="mt-4 space-y-2.5">
            {activity.map((entry) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
              />
            ))}
          </ShowMore>
        )}
      </section>
    </div>
  )
}

function PermissionSwitches({
  value,
  grantable,
  onChange,
}: {
  value: TeamPermission[]
  grantable: TeamPermission[]
  onChange: (
    next: TeamPermission[],
  ) => void
}) {
  const t =
    useTranslations("TeamPage")

  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {TEAM_PERMISSIONS.map((permission) => {
        const on =
          value.includes(permission)

        const allowed =
          grantable.includes(permission)

        return (
          <Toggle
            key={permission}
            checked={on}
            disabled={!allowed}
            className={`rounded-md border border-line px-3 py-2 ${allowed ? "" : "opacity-50"}`}
            label={
              <span className="text-sm font-medium">
                {t(`permissions.${permission}`)}
              </span>
            }
            onCheckedChange={() =>
              onChange(
                on
                  ? value.filter(
                    (item) =>
                      item !== permission,
                  )
                  : [
                    ...value,
                    permission,
                  ],
              )
            }
          />
        )
      })}
    </div>
  )
}

function MemberRow({
  member,
  grantable,
  call,
  errorText,
  onError,
}: {
  member: MemberView
  grantable: TeamPermission[]
  call: (
    url: string,
    method: string,
    body?: unknown,
  ) => Promise<ApiResult>
  errorText: (
    code: string | undefined,
  ) => string
  onError: (
    message: string | null,
  ) => void
}) {
  const t =
    useTranslations("TeamPage")

  const router =
    useRouter()

  const [open, setOpen] =
    useState(false)

  const [role, setRole] =
    useState(member.role)

  const [permissions, setPermissions] =
    useState(member.permissions)

  const [busy, setBusy] =
    useState(false)

  const [saved, setSaved] =
    useState(false)

  const [link, setLink] =
    useState<{
      url: string
      emailed: boolean
    } | null>(null)

  const url =
    `/api/promoter/team/members/${member.id}`

  async function run(
    method: string,
    body?: unknown,
  ) {
    setBusy(true)
    onError(null)

    const result =
      await call(url, method, body)

    setBusy(false)

    if (!result.ok) {
      onError(
        errorText(result.error?.code),
      )
      return null
    }

    return result
  }

  const label =
    member.name ??
    member.email

  return (
    <li className="rounded-md border border-line p-4 transition hover:border-white/25">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-black text-white">
            {label}
          </p>
          <p className="truncate text-xs text-white/65">
            {member.email} · {t(`roles.${member.role}.name`)}
          </p>
        </div>

        <span className={`rounded-full px-3 py-1 text-xs font-black ${
          member.status === "active"
            ? "bg-[#c7ff1a]/15 text-[#c7ff1a]"
            : member.inviteExpired
              ? "bg-red-400/15 text-red-200"
              : "bg-[#45dfff]/15 text-[#45dfff]"
        }`}
        >
          {member.status === "active"
            ? t("members.active")
            : member.inviteExpired
              ? t("members.expired")
              : t("members.invited")}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() =>
            setOpen(!open)
          }
          className={`inline-flex min-h-10 items-center gap-1.5 rounded-md border px-4 text-xs font-black transition active:scale-[.98] ${
            open
              ? "border-lime bg-lime/10 text-lime"
              : "border-line text-white hover:border-white/40"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {t("invite.customize")}
        </button>

        {member.status === "invited" && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const result =
                await run(
                  "PATCH",
                  {
                    resend: true,
                  },
                )

              setLink(
                result?.data?.inviteUrl
                  ? {
                    url:
                      result.data.inviteUrl,
                    emailed:
                      result.data.emailed !==
                      false,
                  }
                  : null,
              )
              router.refresh()
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line px-4 text-xs font-black text-white transition hover:border-white/40 active:scale-[.98] disabled:opacity-40"
          >
            <Mail className="h-3.5 w-3.5" />
            {t("members.resend")}
          </button>
        )}

        <HoldToConfirm
          tone="danger"
          disabled={busy}
          onConfirm={async () => {
            // Holding the button is the confirmation (members.confirmRemove
            // used to be a window.confirm).
            if (await run("DELETE")) {
              router.refresh()
            }
          }}
          className="!min-h-10 gap-1.5 !px-4 !text-xs disabled:opacity-40"
        >
          <Trash2 aria-hidden className="h-3.5 w-3.5" />
          {t("members.remove")}
        </HoldToConfirm>
      </div>

      {link && (
        <InviteLinkBox
          message={
            link.emailed
              ? t("invite.sent", {
                email: member.email,
              })
              : t("invite.notEmailed")
          }
          url={link.url}
        />
      )}

      <Collapse open={open}>
        <div className="mt-4">
          <TabPill
            size="sm"
            label={t("invite.role")}
            value={role}
            onChange={(value) => {
              const option =
                value as (typeof TEAM_ROLES)[number]
              setRole(option)
              setPermissions(
                ROLE_PRESETS[option].filter(
                  (permission) =>
                    grantable.includes(permission),
                ),
              )
              setSaved(false)
            }}
            items={TEAM_ROLES.map((option) => ({
              value: option,
              label: t(`roles.${option}.name`),
            }))}
          />

          <PermissionSwitches
            value={permissions}
            grantable={grantable}
            onChange={(next) => {
              setPermissions(next)
              setSaved(false)
            }}
          />

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (
                await run(
                  "PATCH",
                  {
                    role,
                    permissions,
                  },
                )
              ) {
                setSaved(true)
                router.refresh()
              }
            }}
            className="tt-primary mt-3 gap-2 disabled:opacity-40"
          >
            {saved && (
              <Check className="h-4 w-4" />
            )}
            {saved
              ? t("members.saved")
              : t("members.save")}
          </button>
        </div>
      </Collapse>
    </li>
  )
}

// The invite link with a big Copy link button, after an invite or a new invite,
// so it can be shared on WhatsApp when the email doesn't arrive.
function InviteLinkBox({
  message,
  url,
}: {
  message: string
  url: string
}) {
  const t =
    useTranslations("TeamPage")

  const [copied, setCopied] =
    useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(
        () => setCopied(false),
        2500,
      )
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="mt-4 rounded-md border border-lime/30 bg-lime/[0.06] p-4 text-sm">
      <p className="font-semibold text-[#c7ff1a]">
        {message}
      </p>

      {url && (
        <>
          <p className="mt-1 text-xs text-white/70">
            {t("invite.shareHint")}
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-black/40 px-3 py-2.5 text-xs text-white/80">
              {url}
            </code>

            <button
              type="button"
              onClick={() =>
                void copy()
              }
              className="tt-primary shrink-0 gap-1.5 !text-xs"
            >
              {copied ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied
                ? t("invite.copied")
                : t("invite.copy")}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// One line of Recent activity: a coloured icon for what happened, who did it,
// who or what it was about, and the role as a coloured pill (the same colours
// as the invite email).
const ACTIVITY_STYLE: Record<string, {
  icon: typeof Mail
  tone: string
}> = {
  "team.invited": {
    icon: Mail,
    tone: "bg-[#45dfff]/15 text-[#45dfff]",
  },
  "team.joined": {
    icon: UserCheck,
    tone: "bg-[#c7ff1a]/15 text-[#c7ff1a]",
  },
  "team.updated": {
    icon: SlidersHorizontal,
    tone: "bg-[#b46bff]/15 text-[#d9b8ff]",
  },
  "team.removed": {
    icon: Trash2,
    tone: "bg-[#ff65d8]/15 text-[#ff8fe3]",
  },
  "team.renamed": {
    icon: Pencil,
    tone: "bg-white/10 text-white",
  },
  "event.created": {
    icon: CalendarPlus,
    tone: "bg-[#c7ff1a]/15 text-[#c7ff1a]",
  },
}

const ROLE_PILL: Record<string, string> = {
  manager: "bg-[#b46bff] text-black",
  marketing: "bg-[#ff65d8] text-black",
  door: "bg-[#45dfff] text-black",
  readonly: "bg-[#e5e7eb] text-black",
}

// "person@x.com (marketing)" or "person@x.com (door: checkin.scan, …)".
function parseActivityDetail(
  detail: string,
) {
  const match =
    detail.match(
      /^(.*?) \((manager|marketing|door|readonly)(?::\s*(.*))?\)$/,
    )

  if (!match) {
    return {
      subject: detail,
      role: null,
      permissionCount: null,
    }
  }

  const permissions =
    match[3]
      ?.split(",")
      .map((item) => item.trim())
      .filter(
        (item) =>
          item &&
          item !== "-",
      )

  return {
    subject: match[1],
    role: match[2],
    permissionCount:
      permissions === undefined
        ? null
        : permissions.length,
  }
}

function ActivityRow({
  entry,
}: {
  entry: ActivityView
}) {
  const t =
    useTranslations("TeamPage")

  const format =
    useFormatter()

  const style =
    ACTIVITY_STYLE[entry.action] ?? {
      icon: History,
      tone: "bg-white/10 text-white",
    }

  const Icon =
    style.icon

  const detail =
    entry.detail
      ? parseActivityDetail(entry.detail)
      : null

  return (
    <li className="flex items-start gap-3 rounded-md border border-line bg-white/[0.02] p-3.5 sm:items-center sm:p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.tone}`}>
        <Icon
          aria-hidden="true"
          className="h-5 w-5"
        />
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-6 text-white/85">
          <span className="font-black text-white">
            {entry.actor}
          </span>{" "}
          {t.has(`activity.actions.${entry.action}`)
            ? t(`activity.actions.${entry.action}`)
            : entry.action}{" "}
          {detail && (
            <span className="break-all font-bold text-white">
              {detail.subject}
            </span>
          )}
        </p>

        {detail?.role && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${ROLE_PILL[detail.role]}`}>
              {t(`roles.${detail.role}.name`)}
            </span>

            {detail.permissionCount !== null && (
              <span className="text-xs font-semibold text-white/70">
                {t("activity.permissionCount", {
                  count: detail.permissionCount,
                })}
              </span>
            )}
          </div>
        )}
      </div>

      <span className="shrink-0 pt-0.5 text-xs font-semibold text-white/65 sm:pt-0">
        {format.relativeTime(
          new Date(entry.createdAt),
        )}
      </span>
    </li>
  )
}

