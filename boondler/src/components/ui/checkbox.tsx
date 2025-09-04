"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type CheckboxProps = {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  id?: string
  className?: string
  name?: string
  value?: string
}

function Checkbox({ checked, defaultChecked, onCheckedChange, disabled, id, className, name, value }: CheckboxProps) {
  return (
    <input
      type="checkbox"
      id={id}
      name={name}
      value={value}
      checked={checked}
      defaultChecked={defaultChecked}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      disabled={disabled}
      data-slot="checkbox"
      className={cn(
        "accent-primary border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 h-4 w-4 shrink-0 rounded-sm border bg-transparent shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    />
  )
}

export { Checkbox }


