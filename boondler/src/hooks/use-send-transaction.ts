"use client"

import { useCallback } from "react"
import { useTransactionToasts } from "@/hooks/use-transaction-toasts"
import { sendSolTransfer, sendSplTransfer, sendSignedTransaction, TransferProgress } from "@/lib/helius"

export function useSendTransaction() {
  const toast = useTransactionToasts()
  const TIMEOUT_MS = 60_000

  const formatCountdown = (msLeft: number) => `${Math.ceil(msLeft / 1000)}s remaining`

  const withTimeout = useCallback(async <T,>(
    runner: (onProgress: (s: TransferProgress, sig?: string) => void) => Promise<T>
  ): Promise<T> => {
    const id = toast.show("Sending…", "Submitting to network")
    const start = Date.now()
    let lastSig: string | undefined
    let done = false
    const interval = setInterval(() => {
      if (done) return
      const msLeft = Math.max(0, TIMEOUT_MS - (Date.now() - start))
      toast.update(id, { title: "Sending…", description: `Submitting to network • ${formatCountdown(msLeft)}`, loading: true })
      if (msLeft === 0) {
        clearInterval(interval)
      }
    }, 1000)

    try {
      const result = await Promise.race([
        runner((s, sig) => {
          if (sig) lastSig = sig
          const msLeft = Math.max(0, TIMEOUT_MS - (Date.now() - start))
          if (s === "sending") toast.update(id, { title: "Sending…", description: `Submitting to network • ${formatCountdown(msLeft)}`, loading: true })
          if (s === "submitted") toast.update(id, { title: "Submitted", description: `Waiting for processing… • ${formatCountdown(msLeft)}`, loading: true })
          if (s === "processed") toast.update(id, { title: "Processed", description: `Waiting for confirmations… • ${formatCountdown(msLeft)}`, loading: true })
          if (s === "confirmed") toast.update(id, { title: "Confirmed", description: `Finalizing…`, loading: true })
        }),
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Transaction timed out after 60s")), TIMEOUT_MS)),
      ])
      done = true
      clearInterval(interval)
      if (lastSig) {
        const url = `https://solscan.io/tx/${lastSig}`
        toast.success(id, "Success", "Transaction confirmed", {
          label: "View on Solscan",
          onClick: () => {
            if (typeof window !== "undefined") window.open(url, "_blank")
          },
        })
      } else {
        toast.success(id, "Success", "Transaction confirmed")
      }
      return result
    } catch (err: any) {
      done = true
      clearInterval(interval)
      toast.error(id, "Failed", err?.message ?? "Transaction failed or timed out")
      throw err
    }
  }, [toast])

  const sendSol = useCallback(async (args: Parameters<typeof sendSolTransfer>[0]) => {
    return withTimeout<string>(async (onProgress) => sendSolTransfer({ ...args, onProgress }))
  }, [withTimeout])

  const sendSpl = useCallback(async (args: Parameters<typeof sendSplTransfer>[0]) => {
    return withTimeout<string>(async (onProgress) => sendSplTransfer({ ...args, onProgress }))
  }, [withTimeout])

  const sendBatch = useCallback(async (tasks: Array<{ kind: "sol" | "spl" | "signed"; args: any }>) => {
    if (!tasks.length) return [] as string[]
    const results: string[] = []
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i]
      const sig = await withTimeout<string>(async (onProgress) => {
        if (t.kind === "sol") return sendSolTransfer({ ...t.args, onProgress })
        if (t.kind === "spl") return sendSplTransfer({ ...t.args, onProgress })
        return sendSignedTransaction({ ...t.args, onProgress })
      })
      results.push(sig)
    }
    return results
  }, [withTimeout])

  return { sendSol, sendSpl, sendBatch }
}


