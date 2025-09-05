export type TokenAsset = {
  mint: string
  amountRaw: string
  amount: string
  decimals: number
  symbol?: string
  name?: string
  icon?: string
}

export type PortfolioWallet = {
  label: string
  address: string
}

export type PriceMap = import("@/lib/jup").PriceMap
export type LiveMetrics = import("@/lib/pumpfun").LiveMetrics
