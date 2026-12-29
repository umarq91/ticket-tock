"use client"

// Tappable choice buttons in TicketTock colours, instead of dropdowns
// (Chad, 28 Nov: "make this look like TicketTock, different choices are
// different colour buttons"). Built on real radio inputs, so forms,
// FormData, keyboard use and the browser's "required" check all work.
// Use controlled (value + onChange) or uncontrolled (defaultValue + name).

import {
  Check,
} from "lucide-react"

export interface ChoiceOption {
  value: string
  label: string
  // Optional short line under the label.
  hint?: string
}

// Lime, blue, pink, purple, in turn, so neighbours never match.
const COLORS = [
  {
    idle: "border-lime/40 text-lime hover:border-lime",
    picked: "has-[:checked]:border-lime has-[:checked]:bg-lime has-[:checked]:text-black",
  },
  {
    idle: "border-lime/40 text-lime hover:border-lime",
    picked: "has-[:checked]:border-lime has-[:checked]:bg-lime has-[:checked]:text-black",
  },
  {
    idle: "border-danger/40 text-danger hover:border-danger",
    picked: "has-[:checked]:border-danger has-[:checked]:bg-danger has-[:checked]:text-black",
  },
  {
    idle: "border-lime/40 text-lime hover:border-lime",
    picked: "has-[:checked]:border-lime has-[:checked]:bg-lime has-[:checked]:text-black",
  },
] as const

export function ChoiceButtons({
  id,
  name,
  options,
  value,
  defaultValue,
  onChange,
  required = false,
  ariaLabelledBy,
}: {
  id?: string
  name: string
  options: ChoiceOption[]
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  required?: boolean
  ariaLabelledBy?: string
}) {
  const controlled =
    value !== undefined

  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={ariaLabelledBy}
      className="mt-2 flex flex-wrap gap-2"
    >
      {options.map((option, index) => {
        const color =
          COLORS[index % COLORS.length]

        return (
          <label
            key={option.value}
            className={`group relative inline-flex min-h-11 cursor-pointer select-none items-center rounded-md border px-4 py-2 text-sm font-black transition-[background-color,border-color,color,transform] duration-200 ease-out focus-within:ring-2 focus-within:ring-white/40 active:scale-[.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${color.idle} ${color.picked}`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              required={required}
              {...(controlled
                ? {
                  checked:
                    value === option.value,
                  onChange: () =>
                    onChange?.(option.value),
                }
                : {
                  defaultChecked:
                    defaultValue === option.value,
                  onChange: () =>
                    onChange?.(option.value),
                })}
              className="sr-only"
            />

            <Check
              aria-hidden="true"
              className="h-4 w-0 scale-50 opacity-0 transition-all duration-200 ease-out group-has-[:checked]:mr-1.5 group-has-[:checked]:w-4 group-has-[:checked]:scale-100 group-has-[:checked]:opacity-100 motion-reduce:transition-none"
            />

            <span>
              {option.label}

              {option.hint && (
                <span className="block text-xs font-semibold opacity-80">
                  {option.hint}
                </span>
              )}
            </span>
          </label>
        )
      })}
    </div>
  )
}
