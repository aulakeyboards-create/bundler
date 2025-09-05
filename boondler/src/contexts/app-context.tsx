"use client"

import React from "react"
import {
  JUP_PRICE_API,
  WSOL_MINT,
  AUTO_REFRESH_SOL_PRICE_INTERVAL_MS,
  LAMPORTS_PER_SOL,
  DEFAULT_TRADING_QUICK_SOL_AMOUNTS,
  DEFAULT_TRADING_QUICK_PERCENTS,
  DEFAULT_TRADING_SLIPPAGE_PERCENT,
  DEFAULT_TRANSACTION_BRIBE_SOL,
  DEFAULT_TRANSACTION_FEE_SOL,
  PORTFOLIO_AUTO_REFRESH_TTL_MS,
} from "@/lib/constants"
import { formatUsd } from "@/lib/utils"
import { fetchSolBalanceLamports, fetchWalletTokensHelius } from "@/lib/helius"
import { MoralisPortfolio } from "@/lib/moralis"
import { PriceMap } from "@/lib/types"
import { fetchConsolidatedTokenMeta } from "@/lib/token-meta"

type AppContextValue = {
  solUsd: number | null
  solDecimals: number | null
  lastUpdated: number | null
  isLoading: boolean
  error: string | null
  settings: Settings
  updateSettings: (next: Partial<Settings>) => void
  // Global websocket status for live streams
  wsStatus: "disconnected" | "connecting" | "connected"
  wsActive: number
  wsBegin: () => void
  wsConnected: () => void
  wsEnd: () => void
  // Deploy draft (persisted form state)
  deployDraft: DeployDraft
  updateDeployDraft: (next: Partial<DeployDraft>) => void
  resetDeployDraft: () => void
  // Portfolio cache/state
  portfolio: {
    lamportsByAddress: Record<string, number>
    tokensByAddress: Record<string, MoralisPortfolio["tokens"]>
    tokenPrices: PriceMap
    totalsUsd: number
    totalsSol: number
    lastUpdated: number | null
  }
  isRefreshingPortfolio: boolean
  refreshPortfolio: () => Promise<void>
  // Targeted SOL balance refresh for one or more wallets
  refreshSolBalances: (addresses: string | string[]) => Promise<void>
}

type QuickAmounts = {
  sol: [number, number, number]
  percent: [number, number, number]
}

export type Settings = {
  heliusApiKey: string
  wallets?: Array<{ label: string; address: string }>
  keypairs?: Array<{ label: string; address: string; secret: string }>
  appearance?: {
    theme: "light" | "dark" | "system"
  }
  trading: {
    quickAmounts: QuickAmounts
    defaultSlippagePercent: number
    // Persist the last selected trading token mint for UX continuity
    selectedMint?: string | null
  }
  transaction: {
    bribe: number
    fee: number
  }
}

export type DeployDraft = {
  tokenName: string
  ticker: string
  description: string
  social: { twitter?: string; telegram?: string; website?: string }
  imageDataUrl: string | null
  deployerAddress: string
  deployerBuySol: string
  // Map by wallet address
  bundleByAddress: Record<string, { include: boolean; solAmount: string }>
}

const AppContext = React.createContext<AppContextValue | undefined>(undefined)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<AppContextValue>({
    solUsd: null,
    solDecimals: null,
    lastUpdated: null,
    isLoading: true,
    error: null,
    // Important for hydration: start with deterministic defaults, then hydrate from localStorage on mount
    settings: getDefaultSettings(),
    updateSettings: () => {},
    wsStatus: "disconnected",
    wsActive: 0,
    wsBegin: () => {},
    wsConnected: () => {},
    wsEnd: () => {},
    // Same principle as settings
    deployDraft: getDefaultDeployDraft(),
    updateDeployDraft: () => {},
    resetDeployDraft: () => {},
    portfolio: {
      lamportsByAddress: {},
      tokensByAddress: {},
      tokenPrices: {},
      totalsUsd: 0,
      totalsSol: 0,
      lastUpdated: null,
    },
    isRefreshingPortfolio: false,
    refreshPortfolio: async () => {},
    refreshSolBalances: async () => {},
  })

  // After mount, hydrate settings and deploy draft from localStorage (client-only)
  React.useEffect(() => {
    try {
      const s = localStorage.getItem("app_settings")
      if (s) {
        const parsed = JSON.parse(s) as Settings
        setState((cur) => ({ ...cur, settings: parsed }))
      }
    } catch {}
    try {
      const d = localStorage.getItem("deploy_draft")
      if (d) {
        const parsed = JSON.parse(d) as DeployDraft
        setState((cur) => ({ ...cur, deployDraft: parsed }))
      }
    } catch {}
  }, [])

  const fetchSolPrice = React.useCallback(async () => {
    try {
      setState((s) => ({ ...s, isLoading: true, error: null }))
      const url = new URL(JUP_PRICE_API)
      url.searchParams.set("ids", WSOL_MINT)
      const res = await fetch(url.toString(), { cache: "no-store" })
      if (!res.ok) throw new Error(`JUP price error ${res.status}`)
      const data = (await res.json()) as Record<string, any>
      const sol = data[WSOL_MINT]
      if (!sol || typeof sol.usdPrice !== "number") {
        throw new Error("Malformed price response")
      }
      setState((s) => ({
        ...s,
        solUsd: sol.usdPrice,
        solDecimals: typeof sol.decimals === "number" ? sol.decimals : null,
        lastUpdated: Date.now(),
        isLoading: false,
        error: null,
      }))
    } catch (err: any) {
      setState((s) => ({
        ...s,
        isLoading: false,
        error: err?.message ?? "Failed to fetch SOL price",
      }))
    }
  }, [])

  const wsBegin = React.useCallback(() => {
    setState((s) => {
      const active = (s.wsActive ?? 0) + 1
      const status = s.wsStatus === "connected" ? s.wsStatus : "connecting"
      return { ...s, wsActive: active, wsStatus: status }
    })
  }, [])

  const wsConnected = React.useCallback(() => {
    setState((s) => ({ ...s, wsStatus: "connected" }))
  }, [])

  const wsEnd = React.useCallback(() => {
    setState((s) => {
      const next = Math.max(0, (s.wsActive ?? 0) - 1)
      const status = next === 0 ? "disconnected" : s.wsStatus
      return { ...s, wsActive: next, wsStatus: status }
    })
  }, [])

  React.useEffect(() => {
    fetchSolPrice()
    const id = setInterval(fetchSolPrice, AUTO_REFRESH_SOL_PRICE_INTERVAL_MS)
    return () => clearInterval(id)
  }, [fetchSolPrice])

  const refreshPortfolio = React.useCallback(async () => {
    const wallets = state.settings.wallets ?? []
    if (!wallets.length) {
      setState((s) => ({
        ...s,
        portfolio: {
          lamportsByAddress: {},
          tokensByAddress: {},
          tokenPrices: {},
          totalsUsd: 0,
          totalsSol: 0,
          lastUpdated: Date.now(),
        },
        isRefreshingPortfolio: false,
      }))
      return
    }
    setState((s) => ({ ...s, isRefreshingPortfolio: true }))
    try {
      // Fetch SOL balances
      const lamports = await Promise.all(
        wallets.map((w) =>
          fetchSolBalanceLamports(w.address, state.settings.heliusApiKey).catch(() => 0)
        )
      )
      const lamportsByAddress: Record<string, number> = {}
      wallets.forEach((w, i) => {
        lamportsByAddress[w.address] = lamports[i] ?? 0
      })

      // Fetch tokens per wallet via Helius (parsed token accounts)
      let tokensByAddress: Record<string, MoralisPortfolio["tokens"]> = {}
      const tokenLists = await Promise.all(
        wallets.map((w) => fetchWalletTokensHelius({ heliusApiKey: state.settings.heliusApiKey, address: w.address }).catch(() => []))
      )
      tokenLists.forEach((tokens, i) => {
        tokensByAddress[wallets[i].address] = tokens
      })

      // Collect unique token mints
      const uniqueMints = Array.from(
        new Set(
          Object.values(tokensByAddress)
            .flat()
            .map((t) => t.mint)
        )
      )
      // Fetch prices and metadata via consolidated util
      let tokenPrices: PriceMap = {}
      let tokenMeta: Record<string, any> = {}
      if (uniqueMints.length) {
        const { prices, metaByMint } = await fetchConsolidatedTokenMeta({ heliusApiKey: state.settings.heliusApiKey, mints: uniqueMints })
        tokenPrices = prices
        tokenMeta = metaByMint
      }

      // Compute totals
      const totalSol = Object.values(lamportsByAddress).reduce((sum, l) => sum + l, 0) / LAMPORTS_PER_SOL
      const solUsd = state.solUsd ?? 0
      const totalSolUsd = totalSol * solUsd
      const tokensUsd = Object.values(tokensByAddress).reduce((walletSum, arr) => {
        return (
          walletSum +
          (arr ?? []).reduce((sum, t) => {
            const price = tokenPrices[t.mint]?.usdPrice ?? 0
            return sum + Number(t.amount) * price
          }, 0)
        )
      }, 0)
      const totalsUsd = totalSolUsd + tokensUsd

      setState((s) => ({
        ...s,
        portfolio: {
          lamportsByAddress,
          tokensByAddress: Object.fromEntries(
            Object.entries(tokensByAddress).map(([addr, arr]) => [
              addr,
              (arr || []).map((t) => ({
                ...t,
                name: t.name || tokenMeta[t.mint]?.name || t.name,
                symbol: t.symbol || tokenMeta[t.mint]?.symbol || t.symbol,
                logo: t.logo || tokenMeta[t.mint]?.icon || t.logo,
              })),
            ])
          ),
          tokenPrices,
          totalsUsd,
          totalsSol: totalSol,
          lastUpdated: Date.now(),
        },
        isRefreshingPortfolio: false,
      }))
    } catch (err) {
      setState((s) => ({ ...s, isRefreshingPortfolio: false }))
    }
  }, [state.settings.wallets, state.settings.heliusApiKey, state.solUsd])

  // Targeted SOL balance refresh without waiting on Moralis token data
  const refreshSolBalances = React.useCallback(async (addresses: string | string[]) => {
    const list = Array.isArray(addresses) ? addresses : [addresses]
    const helius = state.settings.heliusApiKey
    if (!helius || list.length === 0) return
    try {
      const lamportsList = await Promise.all(
        list.map((addr) => fetchSolBalanceLamports(addr, helius).catch(() => null))
      )
      setState((s) => {
        const lamportsByAddress: Record<string, number> = { ...s.portfolio.lamportsByAddress }
        list.forEach((addr, i) => {
          const v = lamportsList[i]
          if (typeof v === "number" && isFinite(v as number)) lamportsByAddress[addr] = v as number
        })
        const tokensByAddress = s.portfolio.tokensByAddress
        const tokenPrices = s.portfolio.tokenPrices
        const totalSol = Object.values(lamportsByAddress).reduce((sum, l) => sum + l, 0) / LAMPORTS_PER_SOL
        const solUsd = s.solUsd ?? 0
        const tokensUsd = Object.values(tokensByAddress).reduce((walletSum, arr) => {
          return (
            walletSum +
            (arr ?? []).reduce((sum, t) => {
              const price = tokenPrices[t.mint]?.usdPrice ?? 0
              return sum + Number(t.amount) * price
            }, 0)
          )
        }, 0)
        const totalsUsd = totalSol * solUsd + tokensUsd
        return {
          ...s,
          portfolio: {
            lamportsByAddress,
            tokensByAddress,
            tokenPrices,
            totalsUsd,
            totalsSol: totalSol,
            lastUpdated: Date.now(),
          },
        }
      })
    } catch {}
  }, [state.settings.heliusApiKey])

  const updateSettings = React.useCallback((next: Partial<Settings>) => {
    setState((s) => {
      const merged = { ...s.settings, ...next } as Settings
      try {
        localStorage.setItem("app_settings", JSON.stringify(merged))
      } catch {}
      return { ...s, settings: merged }
    })
  }, [])

  const updateDeployDraft = React.useCallback((next: Partial<DeployDraft>) => {
    setState((s) => {
      const merged = { ...s.deployDraft, ...next } as DeployDraft
      try {
        localStorage.setItem("deploy_draft", JSON.stringify(merged))
      } catch {}
      return { ...s, deployDraft: merged }
    })
  }, [])

  const resetDeployDraft = React.useCallback(() => {
    const defaults = getDefaultDeployDraft()
    setState((s) => ({ ...s, deployDraft: defaults }))
    try {
      localStorage.setItem("deploy_draft", JSON.stringify(defaults))
    } catch {}
  }, [])

  React.useEffect(() => {
    setState((s) => ({
      ...s,
      updateSettings,
      refreshPortfolio,
      refreshSolBalances,
      updateDeployDraft,
      resetDeployDraft,
      wsBegin,
      wsConnected,
      wsEnd,
    }))
  }, [updateSettings, refreshPortfolio, refreshSolBalances, updateDeployDraft, resetDeployDraft, wsBegin, wsConnected, wsEnd])

  // Auto-refresh portfolio when dependencies change
  React.useEffect(() => {
    refreshPortfolio()
  }, [refreshPortfolio])

  // Global TTL for portfolio: auto refresh silently at configured TTL
  React.useEffect(() => {
    const ttlMs = PORTFOLIO_AUTO_REFRESH_TTL_MS
    const last = state.portfolio.lastUpdated
    // If never loaded, do nothing here; initial effect above will load
    if (!last) return
    const msUntil = Math.max(0, last + ttlMs - Date.now())
    const id = setTimeout(() => {
      // Silent auto refresh (no toasts)
      refreshPortfolio()
    }, msUntil)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.portfolio.lastUpdated, refreshPortfolio])

  // Persist settings whenever they change as an extra safety net
  React.useEffect(() => {
    try {
      localStorage.setItem("app_settings", JSON.stringify(state.settings))
    } catch {}
  }, [state.settings])

  // Persist deploy draft on changes (safety in addition to update function)
  React.useEffect(() => {
    try {
      localStorage.setItem("deploy_draft", JSON.stringify(state.deployDraft))
    } catch {}
  }, [state.deployDraft])

  return (
    <AppContext.Provider value={state}>{children}</AppContext.Provider>
  )
}

export function useAppContext(): AppContextValue {
  const ctx = React.useContext(AppContext)
  if (!ctx) throw new Error("useAppContext must be used within AppProvider")
  return ctx
}

function getInitialSettings(): Settings {
  try {
    const fromStorage = localStorage.getItem("app_settings")
    if (fromStorage) return JSON.parse(fromStorage) as Settings
  } catch {}
  return getDefaultSettings()
}

function getInitialDeployDraft(): DeployDraft {
  try {
    const raw = localStorage.getItem("deploy_draft")
    if (raw) return JSON.parse(raw) as DeployDraft
  } catch {}
  return getDefaultDeployDraft()
}

function getDefaultDeployDraft(): DeployDraft {
  return {
    tokenName: "",
    ticker: "",
    description: "",
    social: {},
    imageDataUrl: null,
    deployerAddress: "",
    deployerBuySol: "",
    bundleByAddress: {},
  }
}

function getDefaultSettings(): Settings {
  return {
    heliusApiKey: "",
    wallets: [],
    keypairs: [],
    appearance: { theme: "system" },
    trading: {
      quickAmounts: { sol: [...DEFAULT_TRADING_QUICK_SOL_AMOUNTS] as any, percent: [...DEFAULT_TRADING_QUICK_PERCENTS] as any },
      defaultSlippagePercent: DEFAULT_TRADING_SLIPPAGE_PERCENT,
      selectedMint: null,
    },
    transaction: {
      bribe: DEFAULT_TRANSACTION_BRIBE_SOL,
      fee: DEFAULT_TRANSACTION_FEE_SOL,
    },
  }
}


