"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { DEFAULT_CHART_HEIGHT, GECKOTERMINAL_POOLS_BASE, GECKOTERMINAL_PARAMS } from "@/lib/constants"
import { deriveCanonicalPumpPoolPda } from "@/lib/pumpfun"
import { safePublicKey } from "@/lib/utils"

export function TradingChart({ height = DEFAULT_CHART_HEIGHT, selectedMint }: { height?: number; selectedMint: string | null }) {
  const { metrics } = usePumpfunLive(selectedMint)

  const poolAddress = React.useMemo(() => {
    const pool = metrics?.amm?.pool as any
    if (pool && typeof pool.toBase58 === "function") return pool.toBase58()
    if (selectedMint) {
      const pk = safePublicKey(selectedMint)
      if (pk) {
        try {
          return deriveCanonicalPumpPoolPda({ mint: pk }).toBase58()
        } catch {}
      }
    }
    return null
  }, [metrics, selectedMint])

  const src = React.useMemo(() => {
    if (!poolAddress) return null
    const base = GECKOTERMINAL_POOLS_BASE
    const params = GECKOTERMINAL_PARAMS
    return `${base}${poolAddress}${params}`
  }, [poolAddress])

  return (
    <Card className="w-full overflow-hidden">
      <div className="p-3 border-b text-sm text-muted-foreground">Price Chart</div>
      <div className="relative" style={{ height }}>
        {src ? (
          <iframe
            key={src}
            id="geckoterminal-embed"
            title="GeckoTerminal Embed"
            src={src}
            allow="clipboard-write"
            allowFullScreen
            style={{ width: "100%", height: "100%", border: 0 }}
          />
        ) : (
          <div className="bg-muted/30 flex items-center justify-center h-full">
            <Skeleton className="w-[90%] h-[70%]" />
          </div>
        )}
      </div>
    </Card>
  )
}


