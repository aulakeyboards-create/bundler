"use client"

import * as React from "react"
import { useAppContext } from "@/contexts/app-context"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { LAMPORTS_PER_SOL, DEFAULT_TOTAL_SUPPLY_TOKENS } from "@/lib/constants"

export function WalletSelector({
  selectedAddresses,
  onChange,
  selectedMint,
}: {
  selectedAddresses: string[]
  onChange: (next: string[]) => void
  selectedMint: string | null
}) {
  const { settings } = useAppContext()
  const wallets = settings.wallets ?? []
  const { portfolio } = useAppContext()
  const { metrics } = usePumpfunLive(selectedMint)
  // Keep the last non-zero price to avoid flicker/resets when streams reconnect
  const lastPriceUsdRef = React.useRef<number>(0)
  React.useEffect(() => {
    const v = metrics?.priceUsd
    if (typeof v === "number" && isFinite(v) && v > 0) {
      lastPriceUsdRef.current = v
    }
  }, [metrics?.priceUsd])
  React.useEffect(() => {
    // Reset cache when token changes
    lastPriceUsdRef.current = 0
  }, [selectedMint])

  const allSelected = wallets.length > 0 && selectedAddresses.length === wallets.length
  const indeterminate = selectedAddresses.length > 0 && !allSelected

  function toggleAll() {
    if (allSelected) onChange([])
    else onChange(wallets.map((w) => w.address))
  }

  function toggleOne(address: string) {
    if (selectedAddresses.includes(address)) onChange(selectedAddresses.filter((a) => a !== address))
    else onChange([...selectedAddresses, address])
  }

  return (
    <Card className="w-full p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Checkbox checked={allSelected} onCheckedChange={toggleAll} id="select-all" />
          <Label htmlFor="select-all" className="text-sm">Select all</Label>
        </div>
        <Button variant="outline" size="sm" onClick={() => onChange([])}>Clear</Button>
      </div>
      <ScrollArea className="mt-3 h-[260px]">
        <div className="space-y-2">
          {wallets.map((w) => {
            const lamports = portfolio.lamportsByAddress[w.address] ?? 0
            const sol = lamports / LAMPORTS_PER_SOL
            const tokenArr = (portfolio.tokensByAddress[w.address] ?? [])
            const held = tokenArr.find((t) => t.mint === selectedMint)
            const amountTokens = held ? Number(held.amount || 0) : 0
            const priceUsd = (typeof metrics?.priceUsd === "number" && metrics.priceUsd > 0)
              ? metrics.priceUsd
              : lastPriceUsdRef.current || 0
            const valueUsd = amountTokens * priceUsd
            const totalSupplyRaw = metrics?.curve?.tokenTotalSupply
            const totalSupplyTokens = typeof totalSupplyRaw === "bigint" ? Number(totalSupplyRaw) / 1_000_000 : DEFAULT_TOTAL_SUPPLY_TOKENS
            const pctSupply = totalSupplyTokens > 0 ? (amountTokens / totalSupplyTokens) * 100 : 0

            return (
              <label key={w.address} className="flex items-center gap-3 cursor-pointer p-2 rounded-md border">
                <Checkbox checked={selectedAddresses.includes(w.address)} onCheckedChange={() => toggleOne(w.address)} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{w.label || "Unnamed"}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    <span className="mr-3">SOL: <span className="font-mono tabular-nums">{sol.toFixed(4)}</span></span>
                    <span className="mr-3">Token: <span className="font-mono tabular-nums">${valueUsd.toFixed(2)}</span></span>
                    <span>% Supply: <span className="font-mono tabular-nums">{pctSupply.toFixed(4)}%</span></span>
                  </div>
                </div>
              </label>
            )
          })}
          {wallets.length === 0 && (
            <div className="text-sm text-muted-foreground">No wallets configured. Add wallets in Settings.</div>
          )}
        </div>
      </ScrollArea>
    </Card>
  )
}


