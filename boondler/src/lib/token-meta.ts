import { fetchTokenPrices, type PriceMap, fetchJupTokenMetadataForMints } from "@/lib/jup"
import { fetchHeliusAssetsMetadataMap } from "@/lib/helius"
import type { TokenAsset } from "@/lib/types"

export type ConsolidatedTokenMeta = Pick<TokenAsset, "name" | "symbol" | "icon" | "decimals">

export async function fetchConsolidatedTokenMeta(args: {
  heliusApiKey: string
  mints: string[]
}): Promise<{ prices: PriceMap; metaByMint: Record<string, ConsolidatedTokenMeta> }> {
  const { heliusApiKey, mints } = args
  const ids = Array.from(new Set(mints.filter(Boolean)))
  if (!ids.length) return { prices: {}, metaByMint: {} }
  const [prices, heliusMeta, jupMeta] = await Promise.all([
    fetchTokenPrices(ids).catch(() => ({} as PriceMap)),
    fetchHeliusAssetsMetadataMap({ heliusApiKey, ids }).catch(() => ({} as Record<string, any>)),
    fetchJupTokenMetadataForMints(ids).catch(() => ({} as Record<string, any>)),
  ])
  const metaByMint: Record<string, ConsolidatedTokenMeta> = {}
  for (const id of ids) {
    metaByMint[id] = {
      name: heliusMeta[id]?.name || jupMeta[id]?.name,
      symbol: heliusMeta[id]?.symbol || jupMeta[id]?.symbol,
      icon: heliusMeta[id]?.image || jupMeta[id]?.icon,
      decimals: heliusMeta[id]?.decimals ?? jupMeta[id]?.decimals,
    }
  }
  return { prices, metaByMint }
}


