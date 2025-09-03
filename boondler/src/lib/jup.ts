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


