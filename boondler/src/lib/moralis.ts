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
    nftMetadata = true,
    mediaItems = false,
    excludeSpam = false,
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


