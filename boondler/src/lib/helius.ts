import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js"
import bs58 from "bs58"
import {
  createAssociatedTokenAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token"
import { getHeliusConnection, heliusRpcCall, getBlockhashCached } from "@/lib/rpc"
import { LAMPORTS_PER_SOL, MICRO_LAMPORTS_PER_LAMPORT, COMPUTE_UNITS_DEFAULT } from "@/lib/constants"
import { addPriorityFee } from "@/lib/tx"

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

function keypairFromSecretBase58(secret: string): Keypair {
  return Keypair.fromSecretKey(bs58.decode(secret))
}

export type TransferProgress = "sending" | "submitted" | "processed" | "confirmed"
export type ProgressCallback = (status: TransferProgress, signature?: string) => void

export async function sendSolTransfer(args: {
  heliusApiKey: string
  fromSecretBase58: string
  toAddress: string
  amountSol: number
  tipLamports?: number
  onProgress?: ProgressCallback
}): Promise<string> {
  const { heliusApiKey, fromSecretBase58, toAddress, amountSol, tipLamports = 0, onProgress } = args
  const connection = getHeliusConnection(heliusApiKey, "confirmed")
  const from = keypairFromSecretBase58(fromSecretBase58)
  const to = new PublicKey(toAddress)
  const lamports = Math.floor(amountSol * LAMPORTS_PER_SOL)

  const tx = new Transaction()
  addPriorityFee(tx, tipLamports)
  tx.add(
    SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports })
  )
  tx.feePayer = from.publicKey
  const { blockhash, lastValidBlockHeight } = await getBlockhashCached(connection)
  tx.recentBlockhash = blockhash
  tx.sign(from)
  onProgress?.("sending")
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false })
  onProgress?.("submitted", sig)
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "processed")
  onProgress?.("processed", sig)
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed")
  onProgress?.("confirmed", sig)
  return sig
}

export async function sendSplTransfer(args: {
  heliusApiKey: string
  fromSecretBase58: string
  toAddress: string
  mintAddress: string
  amount: number
  decimals: number
  tipLamports?: number
  onProgress?: ProgressCallback
}): Promise<string> {
  const { heliusApiKey, fromSecretBase58, toAddress, mintAddress, amount, decimals, tipLamports = 0, onProgress } = args
  const connection = getHeliusConnection(heliusApiKey, "confirmed")
  const from = keypairFromSecretBase58(fromSecretBase58)
  const to = new PublicKey(toAddress)
  const mint = new PublicKey(mintAddress)

  const fromAta = await getAssociatedTokenAddress(mint, from.publicKey)
  const toAta = await getAssociatedTokenAddress(mint, to)

  const tx = new Transaction()
  addPriorityFee(tx, tipLamports)

  const toAtaInfo = await connection.getAccountInfo(toAta)
  if (!toAtaInfo) {
    tx.add(createAssociatedTokenAccountInstruction(from.publicKey, toAta, to, mint))
  }

  // Use integer number for token raw amount
  const rawAmount = Math.floor(amount * Math.pow(10, decimals))
  tx.add(
    createTransferCheckedInstruction(
      fromAta,
      mint,
      toAta,
      from.publicKey,
      rawAmount,
      decimals
    )
  )

  tx.feePayer = from.publicKey
  const { blockhash, lastValidBlockHeight } = await getBlockhashCached(connection)
  tx.recentBlockhash = blockhash
  tx.sign(from)
  onProgress?.("sending")
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false })
  onProgress?.("submitted", sig)
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "processed")
  onProgress?.("processed", sig)
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed")
  onProgress?.("confirmed", sig)
  return sig
}

/** Decode a base64 string to Uint8Array in both browser and node-like environments */
function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(b64)
    const len = bin.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const nodeBuf: any = (globalThis as any).Buffer
  if (nodeBuf) {
    return new Uint8Array(nodeBuf.from(b64, "base64"))
  }
  throw new Error("No base64 decoder available")
}

/**
 * Send an already-signed transaction (serialized) and report progress.
 * Accepts a Uint8Array or a base64 string of the raw transaction bytes.
 */
export async function sendSignedTransaction(args: {
  heliusApiKey: string
  signedTransaction: Uint8Array | string
  onProgress?: ProgressCallback
}): Promise<string> {
  const { heliusApiKey, signedTransaction, onProgress } = args
  const connection = getHeliusConnection(heliusApiKey, "confirmed")
  const raw = typeof signedTransaction === "string" ? base64ToBytes(signedTransaction) : signedTransaction

  onProgress?.("sending")
  // Send via Helius Sender (HTTPS global endpoint to avoid CORS)
  const senderEndpoint = "https://sender.helius-rpc.com/fast"
  const payload = {
    jsonrpc: "2.0",
    id: Date.now().toString(),
    method: "sendTransaction",
    params: [
      Buffer.from(raw).toString("base64"),
      {
        encoding: "base64",
        skipPreflight: true,
        maxRetries: 0,
      },
    ],
  }
  const res = await fetch(senderEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  const json = await res.json().catch(() => ({} as any))
  if (!res.ok || json?.error) {
    const errMsg = json?.error?.message || `Sender HTTP ${res.status}`
    throw new Error(errMsg)
  }
  const signature: string = json.result
  onProgress?.("submitted", signature)
  try {
    await connection.confirmTransaction(signature, "processed")
    onProgress?.("processed", signature)
  } catch {}
  try {
    await connection.confirmTransaction(signature, "confirmed")
    onProgress?.("confirmed", signature)
  } catch {}
  return signature
}

/** Estimate the network fee (not including priority fee) for a SOL transfer */
export async function estimateSolTransferNetworkFeeLamports(args: {
  heliusApiKey: string
  fromAddress: string
  toAddress: string
  tipLamports?: number
}): Promise<number> {
  const { heliusApiKey, fromAddress, toAddress, tipLamports = 0 } = args
  const connection = getHeliusConnection(heliusApiKey, "confirmed")
  const from = new PublicKey(fromAddress)
  const to = new PublicKey(toAddress)

  const tx = new Transaction()
  addPriorityFee(tx, tipLamports)
  // Use 1 lamport; fee is independent of transfer amount
  tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1 }))
  tx.feePayer = from
  const { blockhash } = await connection.getLatestBlockhash()
  tx.recentBlockhash = blockhash
  const message = tx.compileMessage()
  const fee = await connection.getFeeForMessage(message, "confirmed")
  return fee?.value ?? 5000
}

/** Estimate base fee and priority fee for a SOL transfer with given priority tip */
export async function estimateSolTransferTotalFeesLamports(args: {
  heliusApiKey: string
  fromAddress: string
  toAddress: string
  tipLamports?: number
}): Promise<{ baseFee: number; priorityFee: number; total: number; unitsConsumed: number }> {
  const { heliusApiKey, fromAddress, toAddress, tipLamports = 0 } = args
  const connection = getHeliusConnection(heliusApiKey, "confirmed")
  const from = new PublicKey(fromAddress)
  const to = new PublicKey(toAddress)

  const tx = new Transaction()
  let microLamportsPerCU = 0
  if (tipLamports > 0) {
    const computeUnits = COMPUTE_UNITS_DEFAULT
    const microLamportsTotal = Math.max(0, Math.floor(tipLamports * MICRO_LAMPORTS_PER_LAMPORT))
    microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    addPriorityFee(tx, tipLamports)
  }
  tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1 }))
  tx.feePayer = from
  const { blockhash } = await connection.getLatestBlockhash()
  tx.recentBlockhash = blockhash

  const message = tx.compileMessage()
  const fee = await connection.getFeeForMessage(message, "confirmed")
  const baseFee = fee?.value ?? 5000
  // Conservative estimate: assume up to the set compute unit limit
  const unitsConsumed = microLamportsPerCU > 0 ? COMPUTE_UNITS_DEFAULT : 0
  const priorityFee = microLamportsPerCU > 0 ? Math.floor((unitsConsumed * microLamportsPerCU) / MICRO_LAMPORTS_PER_LAMPORT) : 0
  const total = baseFee + priorityFee
  return { baseFee, priorityFee, total, unitsConsumed }
}

/** Parse a trade transaction to extract actual token delta and SOL used/received for a given user */
export async function extractTradeFromTransaction(args: {
  heliusApiKey: string
  signature: string
  userAddress: string
  tokenMint: string
}): Promise<{ tokens: number; side: "buy" | "sell"; solLamports?: number } | null> {
  const { heliusApiKey, signature, userAddress, tokenMint } = args
  try {
    const connection = getHeliusConnection(heliusApiKey, "confirmed")
    const tx = await connection.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 })
    if (!tx || !tx.meta) return null
    const pre = (tx.meta.preTokenBalances || []) as any[]
    const post = (tx.meta.postTokenBalances || []) as any[]

    const match = (arr: any[]) => arr.find((b: any) => String(b.mint) === tokenMint && (String(b.owner || "") === userAddress))
    const preB = match(pre)
    const postB = match(post)
    if (!preB && !postB) return null
    const decimals = Number((postB?.uiTokenAmount?.decimals ?? preB?.uiTokenAmount?.decimals) ?? 6)
    const preRaw = BigInt(String(preB?.uiTokenAmount?.amount ?? preB?.amount ?? "0"))
    const postRaw = BigInt(String(postB?.uiTokenAmount?.amount ?? postB?.amount ?? "0"))
    const diffRaw = postRaw - preRaw
    const side: "buy" | "sell" = diffRaw >= BigInt(0) ? "buy" : "sell"
    const tokens = Math.abs(Number(diffRaw)) / Math.pow(10, decimals)

    // Compute SOL delta excluding fee when possible
    let solLamports: number | undefined
    try {
      const keys: string[] = (tx.transaction as any).message.accountKeys.map((k: any) => String(k.pubkey || k))
      const idx = keys.findIndex((k) => k === userAddress)
      if (idx >= 0) {
        const preLamports = Number((tx.meta.preBalances || [])[idx] || 0)
        const postLamports = Number((tx.meta.postBalances || [])[idx] || 0)
        const fee = Number(tx.meta.fee || 0)
        const deltaNet = postLamports - preLamports
        // Approximate trade lamports by removing fee from net change
        solLamports = deltaNet >= 0 ? deltaNet + fee : -deltaNet - fee
        if (solLamports < 0) solLamports = undefined
      }
    } catch {}

    return { tokens, side, solLamports }
  } catch {
    return null
  }
}

// --- Portfolio helpers via Helius RPC ---
export type HeliusParsedTokenAccount = {
  pubkey: string
  mint: string
  amountRaw: string
  decimals: number
}

async function fetchTokenAccountsByOwnerParsed(args: { heliusApiKey: string; owner: string; programId: string }): Promise<HeliusParsedTokenAccount[]> {
  const { heliusApiKey, owner, programId } = args
  type Resp = { result?: { value?: Array<{ pubkey: string; account: { data: { parsed: { info: any } } } }> } }
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "getTokenAccountsByOwner",
    params: [owner, { programId }, { encoding: "jsonParsed", commitment: "processed" }],
  }
  const json = await heliusRpcCall<Resp>(heliusApiKey, body)
  const arr = json?.result?.value ?? []
  const out: HeliusParsedTokenAccount[] = []
  for (const it of arr) {
    try {
      const info = (it as any).account.data.parsed.info
      const mint = String(info.mint)
      const tokenAmount = info.tokenAmount
      const amountRaw = String(tokenAmount.amount)
      const decimals = Number(tokenAmount.decimals)
      out.push({ pubkey: String((it as any).pubkey), mint, amountRaw, decimals })
    } catch {}
  }
  return out
}

export async function fetchWalletTokensHelius(args: { heliusApiKey: string; address: string }): Promise<import("@/lib/moralis").MoralisPortfolio["tokens"]> {
  const { heliusApiKey, address } = args
  const [t0, t22] = await Promise.all([
    fetchTokenAccountsByOwnerParsed({ heliusApiKey, owner: address, programId: TOKEN_PROGRAM_ID.toBase58() }),
    fetchTokenAccountsByOwnerParsed({ heliusApiKey, owner: address, programId: TOKEN_2022_PROGRAM_ID.toBase58() }).catch(() => []),
  ])
  const all = [...t0, ...t22]
  const tokens = all
    .filter((a) => a.amountRaw && a.amountRaw !== "0")
    .map((a) => {
      const amountNum = Number(a.amountRaw) / Math.pow(10, a.decimals)
      return {
        associatedTokenAddress: a.pubkey,
        mint: a.mint,
        amountRaw: a.amountRaw,
        amount: String(amountNum),
        decimals: a.decimals,
        name: undefined,
        symbol: undefined,
        logo: undefined,
      }
    })
  return tokens
}

// --- Asset metadata via Helius DAS getAsset ---
export type HeliusAssetMeta = { name?: string; symbol?: string; image?: string; decimals?: number; kind?: string }

export async function fetchHeliusAssetMetadata(args: { heliusApiKey: string; id: string }): Promise<HeliusAssetMeta> {
  const { heliusApiKey, id } = args
  const body = {
    jsonrpc: "2.0",
    id: "1",
    method: "getAsset",
    params: { id, options: { showFungible: true } },
  }
  try {
    const json: any = await heliusRpcCall<any>(heliusApiKey, body)
    const res = json?.result || json?.["result"] || json
    const content = res?.content || {}
    const meta = content?.metadata || {}
    const links = content?.links || {}
    const tokenInfo = res?.token_info || {}
    return {
      name: typeof meta?.name === "string" ? meta.name : undefined,
      symbol: typeof meta?.symbol === "string" ? meta.symbol : undefined,
      image: typeof links?.image === "string" ? links.image : undefined,
      decimals: typeof tokenInfo?.decimals === "number" ? tokenInfo.decimals : undefined,
      kind: typeof res?.interface === "string" ? res.interface : undefined,
    }
  } catch {
    return {}
  }
}

export async function fetchHeliusAssetsMetadataMap(args: { heliusApiKey: string; ids: string[] }): Promise<Record<string, HeliusAssetMeta>> {
  const { heliusApiKey, ids } = args
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (!unique.length) return {}
  const results = await Promise.all(unique.map((id) => fetchHeliusAssetMetadata({ heliusApiKey, id }).catch(() => ({}))))
  const map: Record<string, HeliusAssetMeta> = {}
  unique.forEach((id, i) => { map[id] = results[i] || {} })
  return map
}


