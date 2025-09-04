"use client"

import { useCallback, useRef } from "react"
import { toast } from "sonner"

export type ToastHandle = {
  id: string | number
  update: (opts: { title?: string; description?: string; loading?: boolean; action?: { label: string; onClick: () => void } | null }) => void
  dismiss: () => void
}

export function useTransactionToasts() {
  const currentId = useRef<string | number | null>(null)

  const show = useCallback((title: string, description?: string) => {
    // Use a single persistent toast; if one exists, update it instead of creating a new one
    if (currentId.current == null) {
      const id = toast.loading(title, { description })
      currentId.current = id
    } else {
      toast.loading(title, { description, id: currentId.current })
    }
    return currentId.current!
  }, [])

  const update = useCallback(
    (id: string | number, opts: { title?: string; description?: string; loading?: boolean; action?: { label: string; onClick: () => void } | null } = {}) => {
      currentId.current = id
      if (opts.loading) {
        toast.loading(opts.title ?? "Processing…", { description: opts.description, id })
        return id
      } else {
        toast.message(opts.title ?? "Done", { description: opts.description, id, action: opts.action ?? undefined })
        return id
      }
    },
    []
  )

  const success = useCallback((id: string | number, title: string, description?: string, action?: { label: string; onClick: () => void }) => {
    toast.success(title, { description, id, action })
    currentId.current = id
    return id
  }, [])

  const error = useCallback((id: string | number, title: string, description?: string) => {
    toast.error(title, { description, id })
    currentId.current = id
    return id
  }, [])

  return { show, update, success, error }
}


