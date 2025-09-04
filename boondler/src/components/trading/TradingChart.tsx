"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { deriveCanonicalPumpPoolPda } from "@/lib/pumpfun"
import { PublicKey } from "@solana/web3.js"

export function TradingChart({ height = 320, selectedMint }: { height?: number; selectedMint: string | null }) {
  const { metrics } = usePumpfunLive(selectedMint)

  const poolAddress = React.useMemo(() => {
    try {
      const pool = metrics?.amm?.pool as any
      if (pool && typeof pool.toBase58 === "function") return pool.toBase58()
    } catch {}
    try {
      if (selectedMint) return deriveCanonicalPumpPoolPda({ mint: new PublicKey(selectedMint) }).toBase58()
    } catch {}
    return null
  }, [metrics, selectedMint])

  const src = React.useMemo(() => {
    if (!poolAddress) return null
    const base = "https://www.geckoterminal.com/solana/pools/"
    const params = "?embed=1&info=0&swaps=0&light_chart=0&chart_type=market_cap&resolution=5m&bg_color=111827"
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


