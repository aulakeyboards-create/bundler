"use client"

import * as React from "react"
import { TokenStatusBar, TokenMeta } from "@/components/trading/TokenStatusBar"
import { WalletSelector } from "@/components/trading/WalletSelector"
import { TradingActions } from "@/components/trading/TradingActions"
import { useAppContext } from "@/contexts/app-context"
import { TradingHistory, TradeEvent } from "@/components/trading/TradingHistory"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { useSendTransaction } from "@/hooks/use-send-transaction"
import { extractTradeFromTransaction } from "@/lib/helius"
import {
  LAMPORTS_PER_SOL,
  MICRO_LAMPORTS_PER_LAMPORT,
  COMPUTE_UNITS_DEFAULT,
  TRADING_HISTORY_MAX,
  SLIDER_MIN_PERCENT,
  SLIDER_MAX_PERCENT,
  TOKEN_RAW_PER_TOKEN_DEFAULT,
  ADDRESS_SHORT_PREFIX,
  PLACEHOLDER_SOL_MARKETCAP_USD,
} from "@/lib/constants"
import { buildPumpBuyTransaction, buildPumpSellTransaction, buildPumpAmmBuyTransaction, buildPumpAmmSellTransaction, warmPumpCurveCache, warmAtaCache, warmPumpGlobalCache, warmAmmPoolCache, warmBlockhash, prewarmPumpBuyState, prewarmPumpSellState, prewarmAmmSwapState } from "@/lib/pumpfun-tx"
import { Keypair } from "@solana/web3.js"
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
      { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", imageUrl: "/globe.svg", marketCapUsd: PLACEHOLDER_SOL_MARKETCAP_USD },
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

  // Persist and hydrate trade history per token
  React.useEffect(() => {
    try {
      if (!selectedMint) return
      const raw = localStorage.getItem(`trade_history:${selectedMint}`)
      if (raw) {
        const parsed = JSON.parse(raw) as TradeEvent[]
        setHistory(parsed)
      } else {
        setHistory([])
      }
    } catch {}
  }, [selectedMint])

  React.useEffect(() => {
    try {
      if (!selectedMint) return
      localStorage.setItem(`trade_history:${selectedMint}`, JSON.stringify(history))
    } catch {}
  }, [history, selectedMint])

  const setSelectedMintPersist = React.useCallback((mint: string) => {
    setSelectedMint(mint)
    try {
      updateSettings({ trading: { ...settings.trading, selectedMint: mint } })
    } catch {}
  }, [updateSettings, settings.trading])

  const toMicroLamportsPerCU = React.useCallback((tipSol: number) => {
    const tipLamports = Math.max(0, Math.floor((tipSol || 0) * LAMPORTS_PER_SOL))
    const computeUnits = COMPUTE_UNITS_DEFAULT
    const microLamportsTotal = Math.floor(tipLamports * MICRO_LAMPORTS_PER_LAMPORT)
    const perCu = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    return perCu
  }, [])

  async function onSubmitTrade(p: { mode: "buy" | "sell"; amount: number; kind: "sol" | "percent"; slippage: number; distribution?: "per" | "split" }) {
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
      const solPerWallet = (p.distribution === "per") ? p.amount : (p.amount / usable.length)
      const priorityFeeMicrolamports = toMicroLamportsPerCU(bribe)
      const buildPromises = usable.map(async (addr) => {
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmBuyTransaction({ mint: selectedMint, user, amountSol: solPerWallet, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
          : await buildPumpBuyTransaction({ mint: selectedMint, user, amountSol: solPerWallet, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
        tx.sign(kp)
        const estTokens = priceSol > 0 ? solPerWallet / priceSol : 0
        return { addr, tx, estTokens, estSol: solPerWallet }
      })
      const built = await Promise.all(buildPromises)
      built.forEach(({ addr, tx, estTokens, estSol }) => {
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
        planned.push({ addr, side: "buy", amountTokens: estTokens, amountSol: estSol })
      })
    }

    if (p.mode === "sell" && p.kind === "percent") {
      const pct = Math.max(SLIDER_MIN_PERCENT, Math.min(SLIDER_MAX_PERCENT, p.amount)) / SLIDER_MAX_PERCENT
      const priorityFeeMicrolamports = toMicroLamportsPerCU(bribe)
      const buildPromises = usable.map(async (addr) => {
        const held = (portfolio.tokensByAddress[addr] || []).find((t) => t.mint === selectedMint)
        const tokensOwned = held ? Number(held.amount || 0) : 0
        const tokensToSellRaw = Math.max(0, Math.floor(tokensOwned * pct * TOKEN_RAW_PER_TOKEN_DEFAULT))
        if (tokensToSellRaw <= 0) return null
        const kp = keypairByAddress[addr]
        const user = { publicKey: kp.publicKey }
        const tx = metrics?.source === "amm_pool"
          ? await buildPumpAmmSellTransaction({ mint: selectedMint, user, amountTokensRaw: tokensToSellRaw, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
          : await buildPumpSellTransaction({ mint: selectedMint, user, amountTokensRaw: tokensToSellRaw, slippagePercent: p.slippage, heliusApiKey: helius, priorityFeeMicrolamports })
        tx.sign(kp)
        const tokens = tokensToSellRaw / TOKEN_RAW_PER_TOKEN_DEFAULT
        const estSol = tokens * priceSol
        return { addr, tx, tokens, estSol }
      })
      const built = (await Promise.all(buildPromises)).filter((x): x is { addr: string; tx: any; tokens: number; estSol: number } => !!x)
      built.forEach(({ addr, tx, tokens, estSol }) => {
        tasks.push({ kind: "signed", args: { heliusApiKey: helius, signedTransaction: tx.serialize() } })
        planned.push({ addr, side: "sell", amountTokens: tokens, amountSol: estSol })
      })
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
      // Replace estimates with actual deltas when possible
      const events: TradeEvent[] = []
      for (let i = 0; i < planned.length; i++) {
        const pl = planned[i]
        const sig = sigs[i]
        let amountTokens = pl.amountTokens
        let side = pl.side
        try {
          const parsed = await extractTradeFromTransaction({ heliusApiKey: helius, signature: sig, userAddress: pl.addr, tokenMint: selectedMint! })
          if (parsed) {
            amountTokens = parsed.tokens
            side = parsed.side
          }
        } catch {}
        events.push({
          id: sig || `${now}-${i}`,
          ts: now,
          walletLabel: byAddr[pl.addr] || pl.addr.slice(0, ADDRESS_SHORT_PREFIX),
          walletAddress: pl.addr,
          tokenSymbol,
          tokenMint: selectedMint!,
          side,
          amountTokens,
          amountSol: pl.amountSol,
          signature: sig,
        })
      }
      if (events.length) setHistory((cur) => [...events, ...cur].slice(0, TRADING_HISTORY_MAX))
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


