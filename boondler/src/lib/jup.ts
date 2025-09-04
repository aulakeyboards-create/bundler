import { JUP_PRICE_API } from "@/lib/constants"

export type PriceMap = Record<
  string,
  {
    blockId?: number | null
    decimals: number
    usdPrice: number
    priceChange24h?: number | null
  }
>

export async function fetchTokenPrices(mints: string[]): Promise<PriceMap> {
  const url = new URL(JUP_PRICE_API)
  url.searchParams.set("ids", mints.join(","))
  const res = await fetch(url.toString(), { cache: "no-store" })
  if (!res.ok) throw new Error(`JUP price error ${res.status}`)
  return (await res.json()) as PriceMap
}

export type JupTokenSearchItem = {
  id: string
  name: string
  symbol: string
  icon?: string | null
  decimals?: number
  mcap?: number | null
}

export async function searchJupTokens(query: string): Promise<JupTokenSearchItem[]> {
  const url = new URL("https://lite-api.jup.ag/tokens/v2/search")
  url.searchParams.set("query", query)
  const res = await fetch(url.toString(), { cache: "no-store" })
  if (!res.ok) return []
  const data = (await res.json()) as any[]
  return (data || []).map((d) => ({
    id: String(d.id),
    name: String(d.name || ""),
    symbol: String(d.symbol || ""),
    icon: d.icon ?? null,
    decimals: typeof d.decimals === "number" ? d.decimals : undefined,
    mcap: typeof d.mcap === "number" ? d.mcap : null,
  }))
}

export async function fetchJupTokenMetadataForMints(mints: string[]): Promise<Record<string, JupTokenSearchItem>> {
  if (!mints.length) return {}
  const url = new URL("https://tokens.jup.ag/token-metadata")
  url.searchParams.set("ids", mints.join(","))
  const res = await fetch(url.toString(), { cache: "no-store" })
  if (!res.ok) return {}
  const data = (await res.json()) as any[]
  const map: Record<string, JupTokenSearchItem> = {}
  for (const d of data || []) {
    const id = String(d.address || d.id)
    if (!id) continue
    map[id] = {
      id,
      name: String(d.name || ""),
      symbol: String(d.symbol || ""),
      icon: d.logoURI || d.icon || null,
      decimals: typeof d.decimals === "number" ? d.decimals : undefined,
      mcap: undefined,
    }
  }
  return map
}


