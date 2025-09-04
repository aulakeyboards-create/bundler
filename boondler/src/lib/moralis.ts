export type MoralisPortfolio = {
  nativeBalance: { lamports: string; solana: string }
  tokens: Array<{
    associatedTokenAddress: string
    mint: string
    amountRaw: string
    amount: string
    decimals: number
    name?: string
    symbol?: string
    logo?: string
  }>
  nfts: Array<any>
}

export type MoralisTokenPriceResponseItem = {
  tokenAddress: string
  pairAddress?: string
  nativePrice?: {
    value: string
    decimals: number
    name: string
    symbol: string
  }
  usdPrice?: number
  exchangeAddress?: string
  exchangeName?: string
  logo?: string
  name?: string
  symbol?: string
  usdPrice24h?: number
  usdPrice24hrUsdChange?: number
  usdPrice24hrPercentChange?: number
  isVerifiedContract?: boolean
}

export async function fetchMoralisPortfolio(args: {
  apiKey: string
  address: string
  network?: "mainnet" | "devnet"
  nftMetadata?: boolean
  mediaItems?: boolean
  excludeSpam?: boolean
}): Promise<MoralisPortfolio> {
  const {
    apiKey,
    address,
    network = "mainnet",
    nftMetadata = false,
    mediaItems = false,
    excludeSpam = true,
  } = args

  const base = `https://solana-gateway.moralis.io/account/${network}/${address}/portfolio`
  const url = new URL(base)
  url.searchParams.set("nftMetadata", String(nftMetadata))
  url.searchParams.set("mediaItems", String(mediaItems))
  url.searchParams.set("excludeSpam", String(excludeSpam))

  const res = await fetch(url.toString(), {
    headers: {
      "X-API-Key": apiKey,
    },
  })

  if (!res.ok) {
    throw new Error(`Moralis portfolio error ${res.status}`)
  }
  return (await res.json()) as MoralisPortfolio
}


export async function fetchMoralisTokenPrices(args: {
  apiKey: string
  network?: "mainnet" | "devnet"
  addresses: string[]
}): Promise<MoralisTokenPriceResponseItem[]> {
  const { apiKey, network = "mainnet", addresses } = args
  const url = `https://solana-gateway.moralis.io/token/${network}/prices`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({ addresses }),
  })
  if (!res.ok) {
    throw new Error(`Moralis prices error ${res.status}`)
  }
  return (await res.json()) as MoralisTokenPriceResponseItem[]
}


