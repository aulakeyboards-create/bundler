export async function fetchSolBalanceLamports(address: string, heliusApiKey: string): Promise<number> {
  const url = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusApiKey)}`
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getBalance",
      params: [address],
    }),
  })
  if (!res.ok) throw new Error(`Helius getBalance error ${res.status}`)
  const json = (await res.json()) as { result?: { value?: number } }
  return json?.result?.value ?? 0
}


