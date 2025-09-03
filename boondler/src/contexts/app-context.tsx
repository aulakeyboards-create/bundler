"use client"

import React from "react"
import { JUP_PRICE_API, WSOL_MINT } from "@/lib/constants"

type AppContextValue = {
  solUsd: number | null
  solDecimals: number | null
  lastUpdated: number | null
  isLoading: boolean
  error: string | null
  settings: Settings
  updateSettings: (next: Partial<Settings>) => void
}

type QuickAmounts = {
  sol: [number, number, number]
  percent: [number, number, number]
}

export type Settings = {
  heliusApiKey: string
  moralisApiKey?: string
  wallets?: Array<{ label: string; address: string }>
  trading: {
    quickAmounts: QuickAmounts
    defaultSlippagePercent: number
  }
  transaction: {
    bribe: number
    fee: number
  }
}

const AppContext = React.createContext<AppContextValue | undefined>(undefined)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<AppContextValue>({
    solUsd: null,
    solDecimals: null,
    lastUpdated: null,
    isLoading: true,
    error: null,
    settings: getInitialSettings(),
    updateSettings: () => {},
  })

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
      setState({
        solUsd: sol.usdPrice,
        solDecimals: typeof sol.decimals === "number" ? sol.decimals : null,
        lastUpdated: Date.now(),
        isLoading: false,
        error: null,
        settings: state.settings,
        updateSettings: state.updateSettings,
      })
    } catch (err: any) {
      setState((s) => ({
        ...s,
        isLoading: false,
        error: err?.message ?? "Failed to fetch SOL price",
      }))
    }
  }, [state.settings, state.updateSettings])

  React.useEffect(() => {
    fetchSolPrice()
    const id = setInterval(fetchSolPrice, 30_000)
    return () => clearInterval(id)
  }, [fetchSolPrice])

  const updateSettings = React.useCallback((next: Partial<Settings>) => {
    setState((s) => {
      const merged = { ...s.settings, ...next } as Settings
      try {
        localStorage.setItem("app_settings", JSON.stringify(merged))
      } catch {}
      return { ...s, settings: merged }
    })
  }, [])

  React.useEffect(() => {
    setState((s) => ({ ...s, updateSettings }))
  }, [updateSettings])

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

function getDefaultSettings(): Settings {
  return {
    heliusApiKey: "",
    moralisApiKey: "",
    wallets: [],
    trading: {
      quickAmounts: { sol: [0.1, 0.25, 0.5], percent: [25, 50, 75] },
      defaultSlippagePercent: 1,
    },
    transaction: {
      bribe: 0.001,
      fee: 0.0001,
    },
  }
}


