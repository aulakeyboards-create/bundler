import { Connection, Commitment, ConnectionConfig } from "@solana/web3.js"
import { BLOCKHASH_TTL_MS } from "@/lib/constants"

const httpUrl = (apiKey: string) => `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`
const wsUrl = (apiKey: string) => `wss://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`

const connectionCache = new Map<string, Connection>()
let blockhashCache: { value: { blockhash: string; lastValidBlockHeight: number }; expiresAtMs: number } | null = null

export function getHeliusConnection(apiKey: string, commitment: Commitment = "confirmed"): Connection {
  const key = `${apiKey}|${commitment}`
  const cached = connectionCache.get(key)
  if (cached) return cached
  const config: ConnectionConfig = { commitment, wsEndpoint: wsUrl(apiKey) }
  const conn = new Connection(httpUrl(apiKey), config)
  connectionCache.set(key, conn)
  return conn
}

export async function getBlockhashCached(connection: Connection): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  const now = Date.now()
  if (blockhashCache && now < blockhashCache.expiresAtMs) {
    return blockhashCache.value
  }
  const res = await connection.getLatestBlockhash("processed")
  blockhashCache = { value: res, expiresAtMs: now + BLOCKHASH_TTL_MS }
  return res
}

export async function heliusRpcCall<T>(apiKey: string, body: any): Promise<T> {
  const url = httpUrl(apiKey)
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`Helius RPC error ${res.status}`)
  return (await res.json()) as T
}


