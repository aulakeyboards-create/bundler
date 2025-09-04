import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js"
import bs58 from "bs58"
import {
  createAssociatedTokenAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token"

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

function getConnection(heliusApiKey: string): Connection {
  return new Connection(`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusApiKey)}`, "confirmed")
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
  const connection = getConnection(heliusApiKey)
  const from = keypairFromSecretBase58(fromSecretBase58)
  const to = new PublicKey(toAddress)
  const lamports = Math.floor(amountSol * 1_000_000_000)

  const tx = new Transaction()
  if (tipLamports > 0) {
    // Set a higher compute unit price as a tip. Approximate CU to 200k.
    const computeUnits = 200_000
    const microLamportsTotal = Math.max(0, Math.floor(tipLamports * 1_000_000))
    const microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: microLamportsPerCU }))
  }
  tx.add(
    SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports })
  )
  tx.feePayer = from.publicKey
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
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
  const connection = getConnection(heliusApiKey)
  const from = keypairFromSecretBase58(fromSecretBase58)
  const to = new PublicKey(toAddress)
  const mint = new PublicKey(mintAddress)

  const fromAta = await getAssociatedTokenAddress(mint, from.publicKey)
  const toAta = await getAssociatedTokenAddress(mint, to)

  const tx = new Transaction()
  if (tipLamports > 0) {
    const computeUnits = 200_000
    const microLamportsTotal = Math.max(0, Math.floor(tipLamports * 1_000_000))
    const microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: microLamportsPerCU }))
  }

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
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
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
  const connection = getConnection(heliusApiKey)
  const raw = typeof signedTransaction === "string" ? base64ToBytes(signedTransaction) : signedTransaction

  onProgress?.("sending")
  try {
    const sig = await connection.sendRawTransaction(raw, { skipPreflight: false })
    onProgress?.("submitted", sig)
    await connection.confirmTransaction(sig, "processed")
    onProgress?.("processed", sig)
    await connection.confirmTransaction(sig, "confirmed")
    onProgress?.("confirmed", sig)
    return sig
  } catch (e: any) {
    // Surface logs when available
    try {
      const logs = await (e?.getLogs?.() as Promise<string[] | undefined>)
      if (logs && logs.length) {
        const msg = e?.message ? `${e.message} | Logs: ${logs.join(" | ")}` : `Logs: ${logs.join(" | ")}`
        const err = new Error(msg)
        ;(err as any).logs = logs
        throw err
      }
    } catch {}
    throw e
  }
}

/** Estimate the network fee (not including priority fee) for a SOL transfer */
export async function estimateSolTransferNetworkFeeLamports(args: {
  heliusApiKey: string
  fromAddress: string
  toAddress: string
  tipLamports?: number
}): Promise<number> {
  const { heliusApiKey, fromAddress, toAddress, tipLamports = 0 } = args
  const connection = getConnection(heliusApiKey)
  const from = new PublicKey(fromAddress)
  const to = new PublicKey(toAddress)

  const tx = new Transaction()
  if (tipLamports > 0) {
    const computeUnits = 200_000
    const microLamportsTotal = Math.max(0, Math.floor(tipLamports * 1_000_000))
    const microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: microLamportsPerCU }))
  }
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
  const connection = getConnection(heliusApiKey)
  const from = new PublicKey(fromAddress)
  const to = new PublicKey(toAddress)

  const tx = new Transaction()
  let microLamportsPerCU = 0
  if (tipLamports > 0) {
    const computeUnits = 200_000
    const microLamportsTotal = Math.max(0, Math.floor(tipLamports * 1_000_000))
    microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
    tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: microLamportsPerCU }))
  }
  tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1 }))
  tx.feePayer = from
  const { blockhash } = await connection.getLatestBlockhash()
  tx.recentBlockhash = blockhash

  const message = tx.compileMessage()
  const fee = await connection.getFeeForMessage(message, "confirmed")
  const baseFee = fee?.value ?? 5000
  // Conservative estimate: assume up to the set compute unit limit
  const unitsConsumed = microLamportsPerCU > 0 ? 200_000 : 0
  const priorityFee = microLamportsPerCU > 0 ? Math.floor((unitsConsumed * microLamportsPerCU) / 1_000_000) : 0
  const total = baseFee + priorityFee
  return { baseFee, priorityFee, total, unitsConsumed }
}

// --- Portfolio helpers via Helius RPC ---
export type HeliusParsedTokenAccount = {
  pubkey: string
  mint: string
  amountRaw: string
  decimals: number
}

async function rpcCall<T>(heliusApiKey: string, body: any): Promise<T> {
  const url = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusApiKey)}`
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`Helius RPC error ${res.status}`)
  const json = await res.json()
  return json as T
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
  const json = await rpcCall<Resp>(heliusApiKey, body)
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


