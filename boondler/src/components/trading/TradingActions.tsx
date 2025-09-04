"use client"

import * as React from "react"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Separator } from "@/components/ui/separator"

export function TradingActions({
  mode,
  onModeChange,
  quickSolAmounts,
  quickPercents,
  defaultSlippagePercent,
  feeSol,
  bribeSol,
  multiWallet,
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
  onSubmit: (params: { mode: "buy" | "sell"; amount: number; kind: "sol" | "percent"; slippage: number }) => void
}) {
  const [amountInput, setAmountInput] = React.useState("")
  const [percentInput, setPercentInput] = React.useState("")
  const [slippage, setSlippage] = React.useState<number>(defaultSlippagePercent)

  const isSellPercentOnly = multiWallet && mode === "sell"
  const amountNumber = isSellPercentOnly ? Number(percentInput || 0) : Number(amountInput || 0)

  function setQuickAmount(v: number) {
    if (isSellPercentOnly) setPercentInput(String(v))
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
          </div>
        </TabsContent>
        <TabsContent value="sell" className="space-y-3">
          {isSellPercentOnly ? (
            <div className="grid gap-2">
              <Label htmlFor="sell-percent">Sell (%) per wallet</Label>
              <Input id="sell-percent" inputMode="decimal" value={percentInput} onChange={(e) => setPercentInput(e.target.value)} placeholder="0" />
              <div className="flex flex-wrap gap-2 pt-1">
                {quickPercents.map((p) => (
                  <Button key={`qp-${p}`} size="sm" variant="secondary" onClick={() => setQuickAmount(p)}>
                    {p}%
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="sell-amount">Amount (Token)</Label>
              <Input id="sell-amount" inputMode="decimal" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} placeholder="0.00" />
              <div className="flex flex-wrap gap-2 pt-1">
                {quickPercents.map((p) => (
                  <Button key={`qp-${p}`} size="sm" variant="secondary" onClick={() => setQuickAmount(p)}>
                    {p}%
                  </Button>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Separator />

      <div className="grid gap-2">
        <Label>Slippage: {slippage}%</Label>
        <Slider value={[slippage]} onValueChange={(v) => setSlippage(v[0] ?? 0)} min={0} max={10} step={0.1} />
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
        onClick={() => onSubmit({ mode, amount: amountNumber, kind: isSellPercentOnly ? "percent" : mode === "sell" ? "percent" : "sol", slippage })}
      >
        {mode === "buy" ? "Buy" : "Sell"}
      </Button>
    </Card>
  )
}


