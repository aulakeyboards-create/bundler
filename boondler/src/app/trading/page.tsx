"use client"

import * as React from "react"
import { TokenStatusBar, TokenMeta } from "@/components/trading/TokenStatusBar"
import { WalletSelector } from "@/components/trading/WalletSelector"
import { TradingActions } from "@/components/trading/TradingActions"
import { useAppContext } from "@/contexts/app-context"
import { TradingHistory, TradeEvent } from "@/components/trading/TradingHistory"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { useSendTransaction } from "@/hooks/use-send-transaction"
import { buildPumpBuyTransaction, buildPumpSellTransaction, buildPumpAmmBuyTransaction, buildPumpAmmSellTransaction, warmPumpCurveCache, warmAtaCache, warmPumpGlobalCache, warmAmmPoolCache, warmBlockhash, prewarmPumpBuyState, prewarmPumpSellState, prewarmAmmSwapState } from "@/lib/pumpfun-tx"
import { Keypair, PublicKey } from "@solana/web3.js"
import bs58 from "bs58"

export default function TradingPage() {
  const { settings, portfolio, updateSettings, refreshSolBalances, refreshPortfolio } = useAppContext()

  const [selectedMint, setSelectedMint] = React.useState<string | null>(settings.trading.selectedMint ?? null)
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

  // Hydrate selected mint from persisted settings when they load
  React.useEffect(() => {
    if (!selectedMint && settings.trading.selectedMint) {
      setSelectedMint(settings.trading.selectedMint)
    }
  }, [settings.trading.selectedMint])

  const setSelectedMintPersist = React.useCallback((mint: string) => {
    setSelectedMint(mint)
    try {
      updateSettings({ trading: { ...settings.trading, selectedMint: mint } })
    } catch {}
  }, [updateSettings, settings.trading])

  const toMicroLamportsPerCU = React.useCallback((tipSol: number) => {
    const tipLamports = Math.max(0, Math.floor((tipSol || 0) * 1_000_000_000))
    const computeUnits = 200_000
    const microLamportsTotal = Math.floor(tipLamports * 1_000_000)
    const perCu = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    return perCu
  }, [])

  async function onSubmitTrade(p: { mode: "buy" | "sell"; amount: number; kind: "sol" | "percent"; slippage: number }) {
    if (!selectedMint) return
    const helius = settings.heliusApiKey
    if (!helius) return
    const priceSol = metrics?.priceSol ?? 0
    const tasks: Array<{ kind: "signed"; args: any }> = []
    const planned: Array<{ addr: string; side: "buy" | "sell"; amountTokens: number; amountSol: number }> = []

    // Resolve selected wallets → keypairs
    const keypairByAddress: Record<string, Keypair> = {}
    ;(settings.keypairs || []).forEach((k) => {
      try {
        keypairByAddress[k.address] = Keypair.fromSecretKey(bs58.decode(k.secret))
      } catch {}
    })
    const usable = selectedWallets.filter((a) => keypairByAddress[a])
    if (usable.length === 0) return

    // Warm only the required path based on the live source to avoid detection at submission
    if (metrics?.source === "amm_pool") {
      await Promise.all([
        warmAmmPoolCache({ mint: selectedMint, heliusApiKey: helius }),
        warmPumpGlobalCache(helius),
        warmBlockhash(helius),
        ...usable.map((addr) => Promise.all([
          warmAtaCache({ owner: keypairByAddress[addr].publicKey, mint: selectedMint, heliusApiKey: helius }),
          prewarmAmmSwapState({ heliusApiKey: helius, mint: selectedMint, user: keypairByAddress[addr].publicKey }),
        ])),
      ])
    } else {
      await Promise.all([
        warmPumpCurveCache({ mint: selectedMint, heliusApiKey: helius }),
        warmPumpGlobalCache(helius),
        warmBlockhash(helius),
        ...usable.map((addr) => Promise.all([
          warmAtaCache({ owner: keypairByAddress[addr].publicKey, mint: selectedMint, heliusApiKey: helius }),
          p.mode === "buy"
            ? prewarmPumpBuyState({ heliusApiKey: helius, mint: selectedMint, user: keypairByAddress[addr].publicKey })
            : prewarmPumpSellState({ heliusApiKey: helius, mint: selectedMint, user: keypairByAddress[addr].publicKey }),
        ])),
      ])
    }

    if (p.mode === "buy" && p.kind === "sol") {
      // Buy tokens using SOL input per wallet (split evenly)
      const solPerWallet = p.amount / usable.length
      for (const addr of usable) {
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const priorityFeeMicrolamports = toMicroLamportsPerCU(bribe)
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmBuyTransaction({ mint: selectedMint, user, amountSol: solPerWallet, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
          : await buildPumpBuyTransaction({ mint: selectedMint, user, amountSol: solPerWallet, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
        tx.sign(kp)
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
        const estTokens = priceSol > 0 ? solPerWallet / priceSol : 0
        planned.push({ addr, side: "buy", amountTokens: estTokens, amountSol: solPerWallet })
      }
    }

    if (p.mode === "sell" && p.kind === "percent") {
      const pct = Math.max(0, Math.min(100, p.amount)) / 100
      for (const addr of usable) {
        const held = (portfolio.tokensByAddress[addr] || []).find((t) => t.mint === selectedMint)
        const tokensOwned = held ? Number(held.amount || 0) : 0
        const tokensToSellRaw = Math.max(0, Math.floor(tokensOwned * pct * 1_000_000))
        if (tokensToSellRaw <= 0) continue
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const priorityFeeMicrolamports = toMicroLamportsPerCU(bribe)
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmSellTransaction({ mint: selectedMint, user, amountTokensRaw: tokensToSellRaw, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
          : await buildPumpSellTransaction({ mint: selectedMint, user, amountTokensRaw: tokensToSellRaw, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
        tx.sign(kp)
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
        const tokens = tokensToSellRaw / 1_000_000
        const estSol = tokens * priceSol
        planned.push({ addr, side: "sell", amountTokens: tokens, amountSol: estSol })
      }
    }

    if (tasks.length) {
      const sigs = await sendBatch(tasks)
      // After confirmation, quickly refresh SOL balances for affected wallets, then full portfolio
      try {
        await refreshSolBalances(usable)
      } catch {}
      // Full refresh to capture token position changes when available
      await refreshPortfolio()

      // Append to trade history (approx amounts based on pre-trade price)
      const tokenSymbol = (() => {
        try {
          for (const arr of Object.values(portfolio.tokensByAddress)) {
            const t = (arr || []).find((x) => x.mint === selectedMint)
            if (t) return (t.symbol || t.name || "Token") as string
          }
        } catch {}
        return "Token"
      })()
      const now = Date.now()
      const byAddr: Record<string, string> = {}
      ;(settings.wallets || []).forEach((w) => { byAddr[w.address] = w.label || "Wallet" })
      const events: TradeEvent[] = planned.map((pl, i) => ({
        id: sigs[i] || `${now}-${i}`,
        ts: now,
        walletLabel: byAddr[pl.addr] || pl.addr.slice(0, 6),
        walletAddress: pl.addr,
        tokenSymbol,
        tokenMint: selectedMint!,
        side: pl.side,
        amountTokens: pl.amountTokens,
        amountSol: pl.amountSol,
      }))
      if (events.length) setHistory((cur) => [...events, ...cur].slice(0, 100))
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2 space-y-4">
        <TokenStatusBar tokens={tokens} selectedMint={selectedMint} onSelectMint={setSelectedMintPersist} />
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
          selectedMint={selectedMint}
          selectedAddresses={selectedWallets}
          onSubmit={(p) => { void onSubmitTrade(p) }}
        />
        <WalletSelector selectedAddresses={selectedWallets} onChange={setSelectedWallets} selectedMint={selectedMint} />
      </div>
    </div>
  )
}


