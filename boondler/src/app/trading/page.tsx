"use client"

import * as React from "react"
import { TokenStatusBar, TokenMeta } from "@/components/trading/TokenStatusBar"
import { WalletSelector } from "@/components/trading/WalletSelector"
import { TradingActions } from "@/components/trading/TradingActions"
import { useAppContext } from "@/contexts/app-context"
import { TradingHistory, TradeEvent } from "@/components/trading/TradingHistory"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { useSendTransaction } from "@/hooks/use-send-transaction"
import { buildPumpBuyTransaction, buildPumpSellTransaction, buildPumpAmmBuyTransaction, buildPumpAmmSellTransaction } from "@/lib/pumpfun-tx"
import { Keypair, PublicKey } from "@solana/web3.js"
import bs58 from "bs58"

export default function TradingPage() {
  const { settings, portfolio } = useAppContext()

  const [selectedMint, setSelectedMint] = React.useState<string | null>(null)
  const [selectedWallets, setSelectedWallets] = React.useState<string[]>([])
  const [mode, setMode] = React.useState<"buy" | "sell">("buy")
  const [history, setHistory] = React.useState<TradeEvent[]>([])

  const tokens: TokenMeta[] = React.useMemo(() => {
    // Placeholder list; in future, populate from portfolio/markets
    return [
      { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", imageUrl: "/globe.svg", marketCapUsd: 90000000000 },
    ]
  }, [])

  const quickSol = settings.trading.quickAmounts.sol
  const quickPct = settings.trading.quickAmounts.percent
  const slippage = settings.trading.defaultSlippagePercent
  const fee = settings.transaction.fee
  const bribe = settings.transaction.bribe

  const multiWallet = selectedWallets.length > 1
  const { metrics } = usePumpfunLive(selectedMint)
  const { sendBatch } = useSendTransaction()

  async function onSubmitTrade(p: { mode: "buy" | "sell"; amount: number; kind: "sol" | "percent"; slippage: number }) {
    if (!selectedMint) return
    const helius = settings.heliusApiKey
    if (!helius) return
    const priceSol = metrics?.priceSol ?? 0
    const tasks: Array<{ kind: "signed"; args: any }> = []

    // Resolve selected wallets → keypairs
    const keypairByAddress: Record<string, Keypair> = {}
    ;(settings.keypairs || []).forEach((k) => {
      try {
        keypairByAddress[k.address] = Keypair.fromSecretKey(bs58.decode(k.secret))
      } catch {}
    })
    const usable = selectedWallets.filter((a) => keypairByAddress[a])
    if (usable.length === 0) return

    if (p.mode === "buy" && p.kind === "sol") {
      // Buy tokens using SOL input per wallet (split evenly)
      const solPerWallet = p.amount / usable.length
      const tokensOutRaw = Math.max(1, Math.floor((solPerWallet / Math.max(1e-12, priceSol)) * 1_000_000))
      const maxSolLamports = Math.max(1, Math.floor(solPerWallet * 1_000_000_000 * (1 + p.slippage / 100)))
      for (const addr of usable) {
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmBuyTransaction({ mint: selectedMint, user, baseAmountOutRaw: tokensOutRaw, maxQuoteAmountInLamports: maxSolLamports, heliusApiKey: helius })
          : await buildPumpBuyTransaction({ mint: selectedMint, user, amountRaw: tokensOutRaw, maxSolCostLamports: maxSolLamports, heliusApiKey: helius })
        tx.sign(kp)
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
      }
    }

    if (p.mode === "sell" && p.kind === "percent") {
      const pct = Math.max(0, Math.min(100, p.amount)) / 100
      for (const addr of usable) {
        const held = (portfolio.tokensByAddress[addr] || []).find((t) => t.mint === selectedMint)
        const tokensOwned = held ? Number(held.amount || 0) : 0
        const tokensToSellRaw = Math.max(0, Math.floor(tokensOwned * pct * 1_000_000))
        if (tokensToSellRaw <= 0) continue
        const minSolLamports = Math.max(1, Math.floor(tokensOwned * pct * priceSol * 1_000_000_000 * (1 - p.slippage / 100)))
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmSellTransaction({ mint: selectedMint, user, baseAmountInRaw: tokensToSellRaw, minQuoteAmountOutLamports: minSolLamports, heliusApiKey: helius })
          : await buildPumpSellTransaction({ mint: selectedMint, user, amountRaw: tokensToSellRaw, minSolOutputLamports: minSolLamports, heliusApiKey: helius })
        tx.sign(kp)
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
      }
    }

    if (tasks.length) {
      await sendBatch(tasks)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2 space-y-4">
        <TokenStatusBar tokens={tokens} selectedMint={selectedMint} onSelectMint={setSelectedMint} />
        <TradingHistory events={history} />
      </div>
      <div className="lg:col-span-1 space-y-4">
        <TradingActions
          mode={mode}
          onModeChange={setMode}
          quickSolAmounts={quickSol}
          quickPercents={quickPct}
          defaultSlippagePercent={slippage}
          feeSol={fee}
          bribeSol={bribe}
          multiWallet={multiWallet}
          onSubmit={(p) => { void onSubmitTrade(p) }}
        />
        <WalletSelector selectedAddresses={selectedWallets} onChange={setSelectedWallets} selectedMint={selectedMint} />
      </div>
    </div>
  )
}


