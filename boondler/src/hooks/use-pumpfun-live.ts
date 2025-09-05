import { useEffect, useMemo, useRef, useState } from "react"
import { useAppContext } from "@/contexts/app-context"
import { subscribePumpfunAuto } from "@/lib/pumpfun"
import type { LiveMetrics } from "@/lib/types"

export type UsePumpfunLiveResult = {
  metrics: LiveMetrics | null
  isLoading: boolean
  error: string | null
}

export function usePumpfunLive(mint: string | null): UsePumpfunLiveResult {
  const { settings, solUsd } = useAppContext()
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const unsubRef = useRef<null | (() => Promise<void>)>(null)
  const lastSolUsdRef = useRef<number>(0)

  // Keep the latest SOL/USD for consistent USD computations
  useEffect(() => {
    if (typeof solUsd === "number" && isFinite(solUsd) && solUsd > 0) {
      lastSolUsdRef.current = solUsd
    }
  }, [solUsd])

  const getSolUsd = useMemo(() => {
    return async () => {
      // Use the latest SOL/USD from context; if null, return 0 for consistent return type
      return typeof solUsd === "number" ? solUsd : 0
    }
  }, [solUsd])

  useEffect(() => {
    const run = async () => {
      if (!mint) return
      if (!settings.heliusApiKey) {
        setError("Missing Helius API key in settings")
        return
      }
      setIsLoading(true)
      setError(null)
      try {
        // Auto detect curve vs AMM; always compute USD market cap when possible
        const unsub = await subscribePumpfunAuto({
          mint,
          options: { heliusApiKey: settings.heliusApiKey, getSolUsd },
          onUpdate: (m) => {
            const solPrice = lastSolUsdRef.current || 0
            const nextPriceUsd = solPrice > 0 ? m.priceSol * solPrice : undefined
            const nextMcapUsd = solPrice > 0 ? m.marketCapSol * solPrice : undefined
            setMetrics((prev) => ({
              ...m,
              priceUsd: (nextPriceUsd && isFinite(nextPriceUsd) && nextPriceUsd > 0) ? nextPriceUsd : (prev?.priceUsd ?? undefined),
              marketCapUsd: (nextMcapUsd && isFinite(nextMcapUsd) && nextMcapUsd > 0) ? nextMcapUsd : (prev?.marketCapUsd ?? undefined),
            }))
          },
        })
        unsubRef.current = unsub
      } catch (e: any) {
        setError(e?.message ?? "Failed to subscribe to Pump.fun state")
      } finally {
        setIsLoading(false)
      }
    }
    run()

    return () => {
      const f = unsubRef.current
      unsubRef.current = null
      if (f) void f().catch(() => {})
    }
  }, [mint, settings.heliusApiKey, getSolUsd, solUsd])

  return { metrics, isLoading, error }
}
