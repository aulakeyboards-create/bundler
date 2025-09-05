"use client"

import { useEffect, useMemo, useState } from "react"
import { useAppContext } from "@/contexts/app-context"
//
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
//
import { useSendTransaction } from "@/hooks/use-send-transaction"
import { estimateSolTransferNetworkFeeLamports, estimateSolTransferTotalFeesLamports, fetchSolBalanceLamports } from "@/lib/helius"
import { LAMPORTS_PER_SOL, DEFAULT_EST_NETWORK_FEE_LAMPORTS, DEFAULT_ATA_RENT_LAMPORTS, SLIDER_MAX_PERCENT } from "@/lib/constants"

type WalletTransferDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  sourceAddress: string | null
}

type AssetOption = {
  type: "sol" | "token"
  symbol: string
  mint?: string
  decimals: number
  balance: number
}

export function WalletTransferDialog({ open, onOpenChange, sourceAddress }: WalletTransferDialogProps) {
  const { settings, portfolio, solUsd, refreshPortfolio, refreshSolBalances } = useAppContext()
  const tx = useSendTransaction()
  const [selectedAsset, setSelectedAsset] = useState<string>("SOL")
  const [amountInput, setAmountInput] = useState<string>("")
  const [percentValue, setPercentValue] = useState<number>(0)
  const [destination, setDestination] = useState<string>("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const sourceLamports = useMemo(() => (sourceAddress ? portfolio.lamportsByAddress[sourceAddress] ?? 0 : 0), [portfolio.lamportsByAddress, sourceAddress])

  const assets: AssetOption[] = useMemo(() => {
    if (!sourceAddress) return []
    const tokens = portfolio.tokensByAddress[sourceAddress] ?? []
    const list: AssetOption[] = [
      { type: "sol", symbol: "SOL", decimals: 9, balance: sourceLamports / LAMPORTS_PER_SOL },
      ...tokens.map((t) => ({
        type: "token" as const,
        symbol: t.symbol || t.name || t.mint,
        mint: t.mint,
        decimals: t.decimals,
        balance: Number(t.amount),
      })),
    ]
    return list
  }, [portfolio.tokensByAddress, sourceAddress, sourceLamports])

  const asset = useMemo(() => assets.find((a) => (a.type === "sol" ? selectedAsset === "SOL" : a.mint === selectedAsset)), [assets, selectedAsset])

  useEffect(() => {
    if (!open) {
      setSelectedAsset("SOL")
      setAmountInput("")
      setPercentValue(0)
      setDestination("")
      setIsSubmitting(false)
    } else {
      // default destination to first other wallet
      const firstOther = (settings.wallets ?? []).find((w) => w.address !== sourceAddress)
      if (firstOther) setDestination(firstOther.address)
    }
  }, [open, settings.wallets, sourceAddress])

  // Update slider percentage when amount changes
  // Percent slider sync will be placed after amount/baseBalance declarations

  const walletsOptions = useMemo(() => (settings.wallets ?? []).filter((w) => w.address !== sourceAddress), [settings.wallets, sourceAddress])

  function parseAmount(input: string, base: number): number {
    const raw = input.trim()
    if (!raw) return 0
    if (raw.endsWith("%")) {
      const pct = Number(raw.slice(0, -1))
      if (!isFinite(pct) || pct <= 0) return 0
      return (pct / 100) * base
    }
    const n = Number(raw)
    return isFinite(n) && n > 0 ? n : 0
  }

  const quickPercents = settings.trading.quickAmounts.percent
  const quickSol = settings.trading.quickAmounts.sol

  // For transfers: use ONLY the configured priority fee, no bribe
  const priorityFeeSol = settings.transaction.fee || 0
  const tipLamports = Math.floor(priorityFeeSol * LAMPORTS_PER_SOL)
  const [estNetworkFeeLamports, setEstNetworkFeeLamports] = useState<number>(DEFAULT_EST_NETWORK_FEE_LAMPORTS)
  const estAtaRentLamports = DEFAULT_ATA_RENT_LAMPORTS // ~0.0021 SOL

  const baseBalance = asset?.balance ?? 0

  function handlePercent(pct: number) {
    setPercentValue(pct)
    const amount = (pct / SLIDER_MAX_PERCENT) * baseBalance
    setAmountInput(amount.toString())
  }

  async function handleMax() {
    if (!asset) return
    if (asset.type === "sol") {
      let lamports = sourceLamports
      try {
        if (sourceAddress && settings.heliusApiKey) {
          lamports = await fetchSolBalanceLamports(sourceAddress, settings.heliusApiKey)
        }
      } catch {}
      let fees = estNetworkFeeLamports
      try {
        if (sourceAddress && destination && settings.heliusApiKey) {
          const { total } = await estimateSolTransferTotalFeesLamports({
            heliusApiKey: settings.heliusApiKey,
            fromAddress: sourceAddress,
            toAddress: destination,
            tipLamports,
          })
          fees = total
          setEstNetworkFeeLamports(total)
        }
      } catch {}
      const sendLamports = Math.max(0, lamports - fees)
      const maxSol = sendLamports / LAMPORTS_PER_SOL
      setAmountInput(maxSol.toString())
    } else {
      setAmountInput(asset.balance.toString())
    }
  }

  const amount = useMemo(() => parseAmount(amountInput, baseBalance), [amountInput, baseBalance])

  // Keep slider in sync with amount input
  useEffect(() => {
    if (baseBalance > 0 && amount > 0) {
      const calculatedPercent = Math.min(SLIDER_MAX_PERCENT, Math.max(0, (amount / baseBalance) * SLIDER_MAX_PERCENT))
      setPercentValue(Math.round(calculatedPercent))
    } else if (amount === 0) {
      setPercentValue(0)
    }
  }, [amount, baseBalance])

  const usdPrice = useMemo(() => {
    if (!asset) return 0
    if (asset.type === "sol") return solUsd ?? 0
    const mint = (assets.find((a) => a.type === "token" && a.mint === selectedAsset)?.mint) || ""
    return portfolio.tokenPrices[mint]?.usdPrice ?? 0
  }, [asset, assets, selectedAsset, portfolio.tokenPrices, solUsd])

  const amountUsd = amount * (usdPrice || 0)

  const canSubmit = useMemo(() => {
    if (!open || !sourceAddress || !destination || !asset) return false
    if (destination === sourceAddress) return false
    if (amount <= 0) return false
    if (asset.type === "sol") {
      const lamportsNeeded = Math.floor(amount * LAMPORTS_PER_SOL) + tipLamports + estNetworkFeeLamports
      return sourceLamports > lamportsNeeded
    } else {
      // Require enough SOL for fees when sending tokens
      const solOk = sourceLamports > (tipLamports + estNetworkFeeLamports + estAtaRentLamports)
      return amount <= (asset.balance || 0) && solOk
    }
  }, [open, sourceAddress, destination, asset, amount, sourceLamports, tipLamports])

  async function onConfirm() {
    if (!sourceAddress || !asset || !destination) return
    const fromKp = (settings.keypairs ?? []).find((kp) => kp.address === sourceAddress)?.secret
    if (!fromKp) {
      toast.error("No private key stored for this wallet")
      return
    }
    setIsSubmitting(true)
    try {
      const heliusApiKey = settings.heliusApiKey
      if (!heliusApiKey) throw new Error("Missing Helius API Key")

      let signature = ""
      if (asset.type === "sol") {
        // Re-estimate network fee just-in-time for accuracy
        let est = estNetworkFeeLamports
        try {
          const { total } = await estimateSolTransferTotalFeesLamports({
            heliusApiKey,
            fromAddress: sourceAddress,
            toAddress: destination,
            tipLamports,
          })
          est = total
          setEstNetworkFeeLamports(total)
        } catch {}
        // Refresh current lamports to avoid stale portfolio
        let currentLamports = sourceLamports
        try {
          if (sourceAddress) {
            currentLamports = await fetchSolBalanceLamports(sourceAddress, heliusApiKey)
          }
        } catch {}
        // Adjust down to the true max sendable amount if user-entered amount is too high
        const lamportsAvailableForSend = Math.max(0, currentLamports - est)
        const lamportsRequested = Math.floor(amount * LAMPORTS_PER_SOL)
        let lamportsToSend = lamportsRequested
        if (lamportsRequested > lamportsAvailableForSend) {
          // Leave zero remainder to avoid rent errors
          lamportsToSend = Math.max(0, lamportsAvailableForSend)
          const adjustedSol = lamportsToSend / LAMPORTS_PER_SOL
          setAmountInput(adjustedSol.toString())
        }
        if (lamportsToSend <= 0) {
          toast.error("Insufficient SOL to cover priority + network fee")
          setIsSubmitting(false)
          return
        }

        signature = await tx.sendSol({
          heliusApiKey,
          fromSecretBase58: fromKp,
          toAddress: destination,
          amountSol: lamportsToSend / LAMPORTS_PER_SOL,
          tipLamports: tipLamports,
        })
      } else {
        const mint = assets.find((a) => a.type === "token" && a.mint === selectedAsset)?.mint!
        signature = await tx.sendSpl({
          heliusApiKey,
          fromSecretBase58: fromKp,
          toAddress: destination,
          mintAddress: mint,
          amount,
          decimals: asset.decimals,
          tipLamports: tipLamports,
        })
      }
      // Fast-path refresh: update SOL balances for source and destination immediately
      try {
        await refreshSolBalances([sourceAddress, destination].filter(Boolean) as string[])
      } catch {}
      // Follow with a full portfolio refresh to pick up token movements when Moralis catches up
      await refreshPortfolio()
      onOpenChange(false)
    } catch (e: any) {
      // Error toast already handled by global sender if we reached it
      if (!/Insufficient SOL/.test(e?.message ?? "")) {
        // Only show an extra toast when we bail before starting the global sender
        // Otherwise, avoid double toasts
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-6">
        <DialogHeader className="text-left pb-4">
          <DialogTitle className="text-xl font-semibold">Transfer</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Select asset, amount, and destination wallet.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Asset Selection */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Asset</Label>
            <Select
              value={asset?.type === "sol" ? "SOL" : selectedAsset}
              onValueChange={(v) => setSelectedAsset(v)}
            >
              <SelectTrigger className="h-10 bg-white border border-gray-200 rounded-lg">
                <SelectValue placeholder="Select asset" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SOL">SOL — { (sourceLamports / LAMPORTS_PER_SOL).toFixed(4) }</SelectItem>
                {(assets.filter((a) => a.type === "token") as AssetOption[]).map((t) => (
                  <SelectItem key={t.mint} value={t.mint!}>
                    {t.symbol} — {t.balance.toFixed(4)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Destination Selection */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">Destination</Label>
            <Select value={destination} onValueChange={setDestination}>
              <SelectTrigger className="h-10 bg-white border border-gray-200 rounded-lg">
                <SelectValue placeholder="Select destination wallet" />
              </SelectTrigger>
              <SelectContent>
                {walletsOptions.map((w) => (
                  <SelectItem key={w.address} value={w.address}>
                    {w.label || "Generated"} — {w.address.slice(0, 4)}…{w.address.slice(-4)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Amount Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium">
                Amount {asset?.symbol ? `(${asset.symbol})` : ""}
              </Label>
              <div className="text-xs text-muted-foreground">
                Balance: {baseBalance.toFixed(6)}
              </div>
            </div>
            
            <Input
              placeholder={`e.g. 0.5${asset?.type === "token" ? "" : " or 50%"}`}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="h-10 bg-white border border-gray-200 rounded-lg"
            />
            
            {/* Quick Selection Buttons */}
            <div className="flex flex-wrap gap-2">
              {quickPercents.map((p) => (
                <Button
                  key={`pct-${p}`}
                  size="sm"
                  variant="outline"
                  onClick={() => handlePercent(p)}
                  className="h-8 px-3 text-xs bg-white border border-gray-200 hover:bg-gray-50"
                >
                  {p}%
                </Button>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={handleMax}
                className="h-8 px-3 text-xs bg-white border border-gray-200 hover:bg-gray-50"
              >
                Max
              </Button>
            </div>
            
            {/* Slider */}
            <div className="space-y-2">
              <Slider 
                value={[percentValue]} 
                max={100} 
                step={1} 
                onValueChange={([v]) => handlePercent(v ?? 0)}
                className="w-full"
              />
              <div className="text-xs text-muted-foreground text-center">
                ≈ ${amountUsd.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Transaction Summary */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">From wallet</span>
              <span className="font-mono text-red-400">
                -{amount.toFixed(6)} {asset?.symbol}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">To wallet</span>
              <span className="font-mono text-green-400">
                +{amount.toFixed(6)} {asset?.symbol}
              </span>
            </div>
            {asset?.type === "sol" ? (
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Fees (priority fee + network)</span>
                <span className="font-mono text-red-400">
                  -{((tipLamports + estNetworkFeeLamports) / LAMPORTS_PER_SOL).toFixed(6)} SOL
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Network fee (incl. ATA)</span>
                <span className="font-mono text-red-400">
                  -{((tipLamports + estNetworkFeeLamports + estAtaRentLamports) / LAMPORTS_PER_SOL).toFixed(6)} SOL
                </span>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="pt-6">
          <Button 
            variant="outline" 
            onClick={() => onOpenChange(false)} 
            disabled={isSubmitting}
            className="h-10 px-6 bg-white border border-gray-200 hover:bg-gray-50"
          >
            Cancel
          </Button>
          <Button 
            onClick={onConfirm} 
            disabled={!canSubmit || isSubmitting}
            className={`h-10 px-6 ${
              canSubmit && !isSubmitting 
                ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? "Transferring…" : "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default WalletTransferDialog


