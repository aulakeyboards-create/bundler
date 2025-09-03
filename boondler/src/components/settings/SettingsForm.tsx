"use client"

import { useMemo, useState } from "react"
import { useAppContext, Settings } from "@/contexts/app-context"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"

export function SettingsForm() {
  const { settings, updateSettings } = useAppContext()

  const [draft, setDraft] = useState<Settings>(settings)

  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings])

  const onSave = () => updateSettings(draft)
  const onReset = () => setDraft(settings)

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>API Settings</CardTitle>
          <CardDescription>Configure external API keys.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="helius">Helius API Key</Label>
            <Input
              id="helius"
              placeholder="Enter Helius API Key"
              value={draft.heliusApiKey}
              onChange={(e) => setDraft({ ...draft, heliusApiKey: e.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="moralis">Moralis API Key</Label>
            <Input
              id="moralis"
              placeholder="Enter Moralis API Key"
              value={draft.moralisApiKey ?? ""}
              onChange={(e) => setDraft({ ...draft, moralisApiKey: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Trading Settings</CardTitle>
          <CardDescription>Quick inputs and default slippage.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-3">
            <Label>Quick Amounts (SOL)</Label>
            <div className="grid grid-cols-3 gap-3">
              {draft.trading.quickAmounts.sol.map((v, i) => (
                <Input
                  key={`sol-${i}`}
                  type="number"
                  step="0.01"
                  value={v}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    const next = [...draft.trading.quickAmounts.sol] as [number, number, number]
                    next[i] = isFinite(val) ? val : 0
                    setDraft({
                      ...draft,
                      trading: { ...draft.trading, quickAmounts: { ...draft.trading.quickAmounts, sol: next } },
                    })
                  }}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-3">
            <Label>Quick Amounts (%)</Label>
            <div className="grid grid-cols-3 gap-3">
              {draft.trading.quickAmounts.percent.map((v, i) => (
                <Input
                  key={`pct-${i}`}
                  type="number"
                  step="1"
                  value={v}
                  onChange={(e) => {
                    const val = Number(e.target.value)
                    const next = [...draft.trading.quickAmounts.percent] as [number, number, number]
                    next[i] = isFinite(val) ? val : 0
                    setDraft({
                      ...draft,
                      trading: { ...draft.trading, quickAmounts: { ...draft.trading.quickAmounts, percent: next } },
                    })
                  }}
                />
              ))}
            </div>
          </div>

          <Separator />

          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="slippage">Default Slippage %</Label>
              <span className="text-sm tabular-nums">{draft.trading.defaultSlippagePercent.toFixed(2)}%</span>
            </div>
            <Slider
              min={0}
              max={10}
              step={0.05}
              value={[draft.trading.defaultSlippagePercent]}
              onValueChange={([v]) =>
                setDraft({
                  ...draft,
                  trading: { ...draft.trading, defaultSlippagePercent: v ?? draft.trading.defaultSlippagePercent },
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Transaction Settings</CardTitle>
          <CardDescription>Configure bribe and fee amounts.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="bribe">Bribe (SOL)</Label>
            <Input
              id="bribe"
              type="number"
              step="0.001"
              value={draft.transaction.bribe}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  transaction: { ...draft.transaction, bribe: Number(e.target.value) || 0 },
                })
              }
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fee">fee (SOL)</Label>
            <Input
              id="fee"
              type="number"
              step="0.001"
              value={draft.transaction.fee}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  transaction: { ...draft.transaction, fee: Number(e.target.value) || 0 },
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wallets</CardTitle>
          <CardDescription>Manage your tracked wallet addresses.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2">
            {(draft.wallets ?? []).map((w, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <Input
                  className="col-span-3"
                  placeholder="Label"
                  value={w.label}
                  onChange={(e) => {
                    const next = [...(draft.wallets ?? [])]
                    next[idx] = { ...next[idx], label: e.target.value }
                    setDraft({ ...draft, wallets: next })
                  }}
                />
                <Input
                  className="col-span-8"
                  placeholder="Public Key"
                  value={w.address}
                  onChange={(e) => {
                    const next = [...(draft.wallets ?? [])]
                    next[idx] = { ...next[idx], address: e.target.value }
                    setDraft({ ...draft, wallets: next })
                  }}
                />
                <Button
                  variant="outline"
                  className="col-span-1"
                  onClick={() => {
                    const next = [...(draft.wallets ?? [])]
                    next.splice(idx, 1)
                    setDraft({ ...draft, wallets: next })
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setDraft({ ...draft, wallets: [...(draft.wallets ?? []), { label: "", address: "" }] })}
              >
                Add Wallet
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-3 justify-end">
        <Button variant="outline" onClick={onReset} disabled={!isDirty}>
          Reset
        </Button>
        <Button onClick={onSave} disabled={!isDirty}>Save Settings</Button>
      </div>
    </div>
  )
}


