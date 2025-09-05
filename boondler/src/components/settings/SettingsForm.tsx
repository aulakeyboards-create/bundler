"use client"

import { useEffect, useMemo, useState } from "react"
import { useAppContext, Settings } from "@/contexts/app-context"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { WSOL_MINT, INPUT_STEP_SOL_MEDIUM, INPUT_STEP_SOL_SMALL, SLIPPAGE_SLIDER_MIN, SLIPPAGE_SLIDER_MAX, SETTINGS_SLIPPAGE_SLIDER_STEP } from "@/lib/constants"
import { fetchSolBalanceLamports } from "@/lib/helius"
import { useTheme } from "next-themes"

type SettingsFormDraft = Pick<Settings, "heliusApiKey" | "trading" | "transaction" | "appearance">

function getFormFromSettings(s: Settings): SettingsFormDraft {
  return {
    heliusApiKey: s.heliusApiKey,
    appearance: s.appearance ?? { theme: "system" },
    trading: s.trading,
    transaction: s.transaction,
  }
}

export function SettingsForm() {
  const { settings, updateSettings } = useAppContext()
  const { setTheme } = useTheme()

  const [draft, setDraft] = useState<SettingsFormDraft>(getFormFromSettings(settings))
  const [isTestingApis, setIsTestingApis] = useState(false)

  // Keep form in sync with external settings changes (avoid overwriting wallets/keypairs)
  useEffect(() => {
    setDraft(getFormFromSettings(settings))
  }, [settings])

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(getFormFromSettings(settings)),
    [draft, settings]
  )

  const onSave = () => {
    // Only update fields from this form; preserve wallets/keypairs
    updateSettings(draft)
    toast.success("Settings saved")
  }
  const onReset = () => setDraft(getFormFromSettings(settings))

  const onTestApis = async () => {
    const heliusKey = draft.heliusApiKey?.trim()
    if (!heliusKey) {
      toast.error("Please enter Helius API key first")
      return
    }
    setIsTestingApis(true)
    try {
      const heliusPromise = fetchSolBalanceLamports(WSOL_MINT, heliusKey)
      const [heliusRes] = await Promise.allSettled([heliusPromise])
      if (heliusRes.status === "fulfilled") {
        toast.success("Helius OK • getBalance reachable")
      } else {
        toast.error(`Helius failed: ${heliusRes.reason?.message ?? "Unknown error"}`)
      }
    } finally {
      setIsTestingApis(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Choose how the app looks.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 w-60">
            <Label htmlFor="theme">Theme</Label>
            <Select
              value={draft.appearance?.theme ?? "system"}
              onValueChange={(value: "light" | "dark" | "system") => {
                setTheme(value)
                setDraft({
                  ...draft,
                  appearance: { theme: value },
                })
              }}
            >
              <SelectTrigger id="theme">
                <SelectValue placeholder="Select theme" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="system">System</SelectItem>
                <SelectItem value="light">Light</SelectItem>
                <SelectItem value="dark">Dark</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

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
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onTestApis} disabled={isTestingApis}>
              {isTestingApis ? "Testing…" : "Test APIs"}
            </Button>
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
                  step={INPUT_STEP_SOL_MEDIUM}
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
              min={SLIPPAGE_SLIDER_MIN}
              max={SLIPPAGE_SLIDER_MAX}
              step={SETTINGS_SLIPPAGE_SLIDER_STEP}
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
              step={INPUT_STEP_SOL_SMALL}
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
            <Label htmlFor="fee">Fee (SOL)</Label>
            <Input
              id="fee"
              type="number"
              step={INPUT_STEP_SOL_SMALL}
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

      {/* Wallet management lives on the Wallets page */}

      <div className="flex gap-3 justify-end">
        <Button variant="outline" onClick={onReset} disabled={!isDirty}>
          Reset
        </Button>
        <Button onClick={onSave} disabled={!isDirty}>Save Settings</Button>
      </div>
    </div>
  )
}


