import { useEffect, useMemo, useRef, useState } from "react"
import { useAppContext } from "@/contexts/app-context"
import { subscribePumpfunAuto, LiveMetrics } from "@/lib/pumpfun"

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
            const solPrice = typeof solUsd === "number" ? solUsd : 0
            const priceUsd = m.priceSol * solPrice
            const marketCapUsd = m.marketCapSol * solPrice
            setMetrics({ ...m, priceUsd, marketCapUsd })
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
