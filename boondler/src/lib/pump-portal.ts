import { Keypair, VersionedTransaction } from "@solana/web3.js"
import bs58 from "bs58"

export type PumpDeployInput = {
  metadata: {
    name: string
    symbol: string
    description: string
    twitter?: string
    telegram?: string
    website?: string
    // Accepts File/Blob (from file input) or data URL string
    file: File | Blob | string | null
  }
  deployer: { address: string; buySol: number }
  bundle: Array<{ address: string; buySol: number }>
  // Map of address -> base58 private key
  secretsByAddress: Record<string, string>
  // Slippage percent (e.g. 10 for 10%)
  slippagePercent: number
  // Priority fees in SOL; first item is used as Jito tip in example
  priorityFeeFirst: number
  priorityFeeRest: number
  // Optional custom mint secret (base58). If omitted, a random mint is generated
  mintSecretBase58?: string
}

export type PumpDeployResult = {
  signatures: string[]
  jitoResponseStatus: number
  jitoResponseText: string
  mint: string
  encodedSignedTransactions: string[]
  bundleId?: string
}

async function ensureFile(input: File | Blob | string | null): Promise<File | Blob> {
  if (!input) throw new Error("Image file is required")
  if (typeof input !== "string") return input
  // input is a data URL or http(s) URL; fetch and convert to Blob
  const res = await fetch(input)
  if (!res.ok) throw new Error("Failed to load image data")
  return await res.blob()
}

async function uploadMetadataToIpfs(meta: PumpDeployInput["metadata"]): Promise<{ metadataUri: string }> {
  const file = await ensureFile(meta.file)
  const formData = new FormData()
  formData.append("file", file)
  formData.append("name", meta.name)
  formData.append("symbol", meta.symbol)
  formData.append("description", meta.description)
  formData.append("twitter", meta.twitter || "")
  formData.append("telegram", meta.telegram || "")
  formData.append("website", meta.website || "")
  formData.append("showName", "true")
  // Use server proxy to avoid CORS; falls back to direct if missing
  const url = "/api/pump/ipfs"
  const res = await fetch(url, { method: "POST", body: formData, cache: "no-store" })
  if (!res.ok) throw new Error(`IPFS upload failed: ${res.status}`)
  const json = (await res.json()) as any
  if (!json?.metadataUri) throw new Error("IPFS upload returned no metadataUri")
  return { metadataUri: json.metadataUri }
}

function requireKeypairForAddress(address: string, secretsByAddress: Record<string, string>): Keypair {
  const secret = secretsByAddress[address]
  if (!secret) throw new Error(`Missing private key for ${address}`)
  try {
    const secretBytes = bs58.decode(secret)
    return Keypair.fromSecretKey(secretBytes)
  } catch (e) {
    throw new Error(`Invalid base58 private key for ${address}`)
  }
}

export const MAX_PUMP_PARTICIPANTS = 10

type BundledArg = {
  publicKey: string
  action: "create" | "buy"
  tokenMetadata?: { name: string; symbol: string; uri: string }
  mint: string
  denominatedInSol: "true" | "false"
  amount: number
  slippage: number
  priorityFee: number
  pool: "pump"
}

export type BuiltBundle = {
  encodedSignedTransactionsBs58: string[]
  signatures: string[]
  mint: string
  args: BundledArg[]
}

export async function buildAndSignPumpPortalBundle(input: PumpDeployInput, opts?: { maxParticipants?: number }): Promise<BuiltBundle> {
  const max = opts?.maxParticipants ?? MAX_PUMP_PARTICIPANTS
  // Collect addresses in order: deployer first, then bundle wallets (max N total)
  const participants = [
    { address: input.deployer.address, buySol: input.deployer.buySol, isDeployer: true },
    ...input.bundle.map((b) => ({ address: b.address, buySol: b.buySol, isDeployer: false })),
  ].slice(0, max)

  if (!participants.length) throw new Error("No participants provided")
  if (!input.metadata?.name || !input.metadata?.symbol) throw new Error("Token name and symbol are required")

  const signerKeypairs = participants.map((p) => requireKeypairForAddress(p.address, input.secretsByAddress))
  const mintKeypair = (() => {
    if (input.mintSecretBase58 && input.mintSecretBase58.trim()) {
      try {
        const b = bs58.decode(input.mintSecretBase58.trim())
        return Keypair.fromSecretKey(b)
      } catch {
        throw new Error("Invalid mint secret (base58)")
      }
    }
    return Keypair.generate()
  })()
  const { metadataUri } = await uploadMetadataToIpfs(input.metadata)

  const args: BundledArg[] = participants.map((p, i) => {
    const common = {
      publicKey: signerKeypairs[i].publicKey.toBase58(),
      mint: mintKeypair.publicKey.toBase58(),
      denominatedInSol: "true" as const,
      amount: Math.max(0, Number(p.buySol) || 0),
      slippage: Math.max(0, Number(input.slippagePercent) || 0),
      priorityFee: i === 0 ? Number(input.priorityFeeFirst) || 0 : Number(input.priorityFeeRest) || 0,
      pool: "pump" as const,
    }
    if (i === 0) {
      return {
        ...common,
        action: "create",
        tokenMetadata: { name: input.metadata.name, symbol: input.metadata.symbol, uri: metadataUri },
      }
    }
    return { ...common, action: "buy" }
  })

  const tradeRes = await fetch("/api/pump/trade-local", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  })
  if (!tradeRes.ok) {
    const text = await tradeRes.text().catch(() => "")
    throw new Error(`trade-local failed: ${tradeRes.status} ${text}`)
  }
  const txsEncoded = (await tradeRes.json()) as string[]
  if (!Array.isArray(txsEncoded) || txsEncoded.length !== args.length) {
    throw new Error("Malformed trade-local response")
  }

  const encodedSignedTransactionsBs58: string[] = []
  const encodedSignedTransactionsB64: string[] = []
  const signatures: string[] = []
  for (let i = 0; i < txsEncoded.length; i++) {
    const txBytes = bs58.decode(txsEncoded[i])
    const tx = VersionedTransaction.deserialize(new Uint8Array(txBytes))
    if (args[i].action === "create") {
      tx.sign([mintKeypair, signerKeypairs[i]])
    } else {
      tx.sign([signerKeypairs[i]])
    }
    const signedBytes = tx.serialize()
    encodedSignedTransactionsBs58.push(bs58.encode(signedBytes))
    encodedSignedTransactionsB64.push(Buffer.from(signedBytes).toString("base64"))
    signatures.push(bs58.encode(tx.signatures[0]))
  }

  return {
    encodedSignedTransactionsBs58,
    // Provide base64 for Jito preferred encoding
    // @ts-ignore - add non-exported field for convenience
    encodedSignedTransactionsB64,
    signatures,
    mint: mintKeypair.publicKey.toBase58(),
    args,
  }
}

export async function deployViaPumpPortal(input: PumpDeployInput): Promise<PumpDeployResult> {
  // Jito bundles allow maximum of 5 transactions
  const built = await buildAndSignPumpPortalBundle(input, { maxParticipants: 5 })

  const encodedSignedTransactions: string[] = (built as any).encodedSignedTransactionsB64 ?? built.encodedSignedTransactionsBs58
  const encoding = (built as any).encodedSignedTransactionsB64 ? "base64" : "base58"

  // Single submission to Jito (no retries)
  const jitoRes = await fetch("/api/jito/send-bundle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ encodedSignedTransactions, encoding }),
  })
  const jitoText = await jitoRes.text().catch(() => "")
  let bundleId: string | undefined
  try {
    const parsed = JSON.parse(jitoText)
    if (parsed && typeof parsed.result === "string") bundleId = parsed.result
  } catch {}

  return {
    signatures: built.signatures,
    jitoResponseStatus: jitoRes.status,
    jitoResponseText: jitoText,
    mint: built.mint,
    encodedSignedTransactions: built.encodedSignedTransactionsBs58,
    bundleId,
  }
}

export async function simulateBundleWithHelius(params: {
  apiKey: string
  encodedSignedTransactionsBs58: string[]
  options?: { skipSigVerify?: boolean; replaceRecentBlockhash?: boolean }
}) {
  const res = await fetch("/api/helius/simulate-bundle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apiKey: params.apiKey,
      encodedSignedTransactionsBs58: params.encodedSignedTransactionsBs58,
      options: params.options || {},
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`simulateBundle failed: ${res.status} ${text}`)
  }
  return await res.json()
}


