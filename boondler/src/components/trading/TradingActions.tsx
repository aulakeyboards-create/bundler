"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { SLIDER_MIN_PERCENT, SLIDER_MAX_PERCENT, SLIPPAGE_SLIDER_MIN, SLIPPAGE_SLIDER_MAX, SLIPPAGE_SLIDER_STEP } from "@/lib/constants"
import { Separator } from "@/components/ui/separator"
import { formatUsd } from "@/lib/utils"
import { useAppContext } from "@/contexts/app-context"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"

export function TradingActions({
  mode,
  onModeChange,
  quickSolAmounts,
  quickPercents,
  defaultSlippagePercent,
  feeSol,
  bribeSol,
  multiWallet,
  selectedMint,
  selectedAddresses,
  onSubmit,
}: {
  mode: "buy" | "sell"
  onModeChange: (m: "buy" | "sell") => void
  quickSolAmounts: number[]
  quickPercents: number[]
  defaultSlippagePercent: number
  feeSol: number
  bribeSol: number
  multiWallet: boolean
  selectedMint: string | null
  selectedAddresses: string[]
  onSubmit: (params: { mode: "buy" | "sell"; amount: number; kind: "sol" | "percent"; slippage: number; distribution?: "per" | "split" }) => void
}) {
  const [amountInput, setAmountInput] = React.useState("")
  const [percentInput, setPercentInput] = React.useState("")
  const [slippage, setSlippage] = React.useState<number>(defaultSlippagePercent)
  const [distribution, setDistribution] = React.useState<"per" | "split">("split")

  // Live price for USD/SOL preview when selling by percent
  const { portfolio } = useAppContext()
  const { metrics } = usePumpfunLive(selectedMint)
  const lastPriceUsdRef = React.useRef<number>(0)
  const lastPriceSolRef = React.useRef<number>(0)
  React.useEffect(() => {
    const u = metrics?.priceUsd
    if (typeof u === "number" && isFinite(u) && u > 0) lastPriceUsdRef.current = u
    const s = metrics?.priceSol
    if (typeof s === "number" && isFinite(s) && s > 0) lastPriceSolRef.current = s
  }, [metrics?.priceUsd, metrics?.priceSol])
  React.useEffect(() => {
    lastPriceUsdRef.current = 0
    lastPriceSolRef.current = 0
  }, [selectedMint])

  const amountNumber = mode === "sell" ? Number(percentInput || 0) : Number(amountInput || 0)

  const percentClamped = React.useMemo(() => {
    const n = Number(percentInput || 0)
    if (!isFinite(n)) return 0
    return Math.max(SLIDER_MIN_PERCENT, Math.min(SLIDER_MAX_PERCENT, n))
  }, [percentInput])

  const totalTokensSelected = React.useMemo(() => {
    if (!selectedMint) return 0
    return selectedAddresses.reduce((sum, addr) => {
      const arr = portfolio.tokensByAddress[addr] ?? []
      const held = arr.find((t) => t.mint === selectedMint)
      const amt = held ? Number(held.amount || 0) : 0
      return sum + (isFinite(amt) ? amt : 0)
    }, 0)
  }, [portfolio.tokensByAddress, selectedAddresses, selectedMint])

  const tokensToSell = React.useMemo(() => {
    return totalTokensSelected * (percentClamped / SLIDER_MAX_PERCENT)
  }, [totalTokensSelected, percentClamped])

  const previewUsd = React.useMemo(() => {
    const price = (typeof metrics?.priceUsd === "number" && metrics.priceUsd > 0)
      ? metrics.priceUsd
      : lastPriceUsdRef.current || 0
    return tokensToSell * price
  }, [tokensToSell, metrics?.priceUsd])

  const previewSol = React.useMemo(() => {
    const price = (typeof metrics?.priceSol === "number" && metrics.priceSol > 0)
      ? metrics.priceSol
      : lastPriceSolRef.current || 0
    return tokensToSell * price
  }, [tokensToSell, metrics?.priceSol])

  function setQuickAmount(v: number) {
    if (mode === "sell") setPercentInput(String(v))
    else setAmountInput(String(v))
  }

  return (
    <Card className="w-full p-3 space-y-3">
      <Tabs value={mode} onValueChange={(v) => onModeChange(v as any)}>
        <TabsList className="w-full">
          <TabsTrigger value="buy" className="w-1/2">Buy</TabsTrigger>
          <TabsTrigger value="sell" className="w-1/2">Sell</TabsTrigger>
        </TabsList>
        <TabsContent value="buy" className="space-y-3">
          <div className="grid gap-2">
            <Label htmlFor="buy-amount">Amount (SOL)</Label>
            <Input id="buy-amount" inputMode="decimal" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} placeholder="0.00" />
            <div className="flex flex-wrap gap-2 pt-1">
              {quickSolAmounts.map((a) => (
                <Button key={`qa-${a}`} size="sm" variant="secondary" onClick={() => setQuickAmount(a)}>
                  {a} SOL
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-sm text-muted-foreground">Distribution:</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={distribution === "per" ? "default" : "secondary"}
                  onClick={() => setDistribution("per")}
                >
                  Per wallet
                </Button>
                <Button
                  size="sm"
                  variant={distribution === "split" ? "default" : "secondary"}
                  onClick={() => setDistribution("split")}
                >
                  Split
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="sell" className="space-y-3">
          <div className="grid gap-2">
            <Label htmlFor="sell-percent">Sell (%) per wallet</Label>
            <div className="relative">
              <Input id="sell-percent" inputMode="decimal" value={percentInput} onChange={(e) => setPercentInput(e.target.value)} placeholder="0" className="pr-36" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono tabular-nums">
                {formatUsd(previewUsd)} / {previewSol.toFixed(4)} SOL
              </span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {quickPercents.map((p) => (
                <Button key={`qp-${p}`} size="sm" variant="secondary" onClick={() => setQuickAmount(p)}>
                  {p}%
                </Button>
              ))}
              {!quickPercents.includes(100) && (
                <Button size="sm" variant="secondary" onClick={() => setQuickAmount(SLIDER_MAX_PERCENT)}>
                  100%
                </Button>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Separator />

      <div className="grid gap-2">
        <Label>Slippage: {slippage}%</Label>
        <Slider value={[slippage]} onValueChange={(v) => setSlippage(v[0] ?? 0)} min={SLIPPAGE_SLIDER_MIN} max={SLIPPAGE_SLIDER_MAX} step={SLIPPAGE_SLIDER_STEP} />
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="flex items-center justify-between p-2 rounded-md border bg-card">
          <span className="text-muted-foreground">Fee</span>
          <span className="font-mono tabular-nums">{feeSol} SOL</span>
        </div>
        <div className="flex items-center justify-between p-2 rounded-md border bg-card">
          <span className="text-muted-foreground">Bribe</span>
          <span className="font-mono tabular-nums">{bribeSol} SOL</span>
        </div>
      </div>

      <Button className="w-full" variant={mode === "buy" ? "default" : "destructive"}
        onClick={() => onSubmit({ mode, amount: amountNumber, kind: mode === "sell" ? "percent" : "sol", slippage, distribution: mode === "buy" ? distribution : undefined })}
      >
        {mode === "buy" ? "Buy" : "Sell"}
      </Button>
    </Card>
  )
}


