import {
  PublicKey,
  SystemProgram,
  Transaction,
  ComputeBudgetProgram,
  Connection,
  TransactionInstruction,
} from "@solana/web3.js"
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
} from "@solana/spl-token"
import {
  PUMP_PROGRAM_ID,
  PUMP_AMM_PROGRAM_ID,
  PUMP_FEES_PROGRAM_ID,
  PUMP_GLOBAL_PDA,
  WSOL_MINT,
  decodeBondingCurveAccount,
  decodeGlobalAccount,
  deriveBondingCurvePda,
  deriveCanonicalPumpPoolPda,
  deriveAmmGlobalConfigPda,
} from "@/lib/pumpfun"
import BN from "bn.js"
import { PumpSdk, getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount } from "@pump-fun/pump-sdk"
import { PumpAmmSdk } from "@pump-fun/pump-swap-sdk"

// Fast builders for Pump.fun bonding-curve and PumpSwap AMM trades.
// Focus: minimal RPC calls; deterministic PDAs; ready-to-send Transaction.

// In-memory per-session caches to minimize RPC for instant submission
const curveCreatorCache = new Map<string, PublicKey>() // mint -> creator
const ataExistsCache = new Map<string, boolean>() // `${owner}-${mint}` -> exists
const poolAtaCache = new Map<string, { baseAta: PublicKey; quoteAta: PublicKey }>() // poolPda -> ATAs
const connectionCache = new Map<string, Connection>() // heliusApiKey -> Connection
let blockhashCache: { value: { blockhash: string; lastValidBlockHeight: number }; expiresAtMs: number } | null = null
const BLOCKHASH_TTL_MS = 1500
// Cached global state bits we need for fast Pump trades
let pumpGlobalFeeRecipientCache: PublicKey | null = null
// Optional cache for AMM pool info that we sometimes read (coin creator route)
const ammPoolInfoCache = new Map<string, { coinCreatorVaultAta: PublicKey | null; coinCreatorVaultAuthority: PublicKey | null }>()

// --- SDK clients + state caches (parity with scripts/simulate.ts) ---
type Cached<T> = { value: T; expiresAtMs: number }
const DEFAULT_CACHE_TTL_MS = 1000
const sdkClientsCache = new Map<string, { connection: Connection; pump: PumpSdk; amm: PumpAmmSdk }>()
let pumpGlobalCache: Cached<any> | null = null
const pumpBuyStateCache = new Map<string, Cached<any>>()
const pumpSellStateCache = new Map<string, Cached<any>>()
const ammSwapStateCache = new Map<string, Cached<any>>()

function getSdkClients(heliusApiKey: string): { connection: Connection; pump: PumpSdk; amm: PumpAmmSdk } {
  const cached = sdkClientsCache.get(heliusApiKey)
  if (cached) return cached
  const connection = getConnection(heliusApiKey)
  const pump = new PumpSdk(connection)
  const amm = new PumpAmmSdk(connection)
  const entry = { connection, pump, amm }
  sdkClientsCache.set(heliusApiKey, entry)
  return entry
}

async function fetchPumpGlobalCached(pump: PumpSdk, ttlMs: number) {
  const t = Date.now()
  if (pumpGlobalCache && t < pumpGlobalCache.expiresAtMs) return { global: pumpGlobalCache.value, cacheHit: true }
  const global = await pump.fetchGlobal()
  pumpGlobalCache = { value: global, expiresAtMs: t + ttlMs }
  return { global, cacheHit: false }
}

async function fetchPumpBuyStateCached(pump: PumpSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `${mint.toBase58()}|${user.toBase58()}`
  const t = Date.now()
  const cached = pumpBuyStateCache.get(key)
  if (cached && t < cached.expiresAtMs) return { ...cached.value, cacheHit: true }
  const result = await pump.fetchBuyState(mint, user)
  pumpBuyStateCache.set(key, { value: result, expiresAtMs: t + ttlMs })
  return { ...result, cacheHit: false }
}

async function fetchPumpSellStateCached(pump: PumpSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `${mint.toBase58()}|${user.toBase58()}`
  const t = Date.now()
  const cached = pumpSellStateCache.get(key)
  if (cached && t < cached.expiresAtMs) return { ...cached.value, cacheHit: true }
  const result = await pump.fetchSellState(mint, user)
  pumpSellStateCache.set(key, { value: result, expiresAtMs: t + ttlMs })
  return { ...result, cacheHit: false }
}

async function fetchAmmSwapStateCached(amm: PumpAmmSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `amm|${mint.toBase58()}|${user.toBase58()}`
  const t = Date.now()
  const cached = ammSwapStateCache.get(key)
  if (cached && t < cached.expiresAtMs) return { swapState: cached.value, cacheHit: true }
  const pool = deriveCanonicalPumpPoolPda({ mint, quoteMint: WSOL_MINT })
  const swapState = await amm.swapSolanaState(pool, user)
  ammSwapStateCache.set(key, { value: swapState, expiresAtMs: t + ttlMs })
  return { swapState, cacheHit: false }
}

export type WalletLike = {
  publicKey: PublicKey
}

type CommonOpts = {
  heliusApiKey: string
  priorityFeeMicrolamports?: number // compute unit price
}

function getConnection(heliusApiKey: string): Connection {
  const existing = connectionCache.get(heliusApiKey)
  if (existing) return existing
  const http = `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusApiKey)}`
  const ws = `wss://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(heliusApiKey)}`
  const conn = new Connection(http, { commitment: "processed", wsEndpoint: ws })
  connectionCache.set(heliusApiKey, conn)
  return conn
}

function u64LE(value: bigint | number): Buffer {
  // Portable little-endian u64 encoding that works in browsers (no Buffer.writeBigUInt64LE)
  let v = typeof value === "number" ? BigInt(Math.floor(value)) : value
  const bytes = new Uint8Array(8)
  for (let i = 0; i < 8; i++) {
    bytes[i] = Number(v & BigInt(0xff))
    v >>= BigInt(8)
  }
  return Buffer.from(bytes)
}

function boolU8(b: boolean): Buffer {
  return Buffer.from([b ? 1 : 0])
}

// Pump program constants from IDL (8-byte discriminators)
const PUMP_IX = {
  buy: Uint8Array.from([102, 6, 61, 18, 1, 218, 235, 234]),
  sell: Uint8Array.from([51, 230, 133, 164, 1, 127, 131, 173]),
}

// Pump AMM program constants from IDL (share discriminators with Pump for buy/sell)
const AMM_IX = {
  buy: Uint8Array.from([102, 6, 61, 18, 1, 218, 235, 234]),
  sell: Uint8Array.from([51, 230, 133, 164, 1, 127, 131, 173]),
}

// Event authority seed in both programs: "__event_authority"
const EVENT_AUTH_SEED = Buffer.from("__event_authority")

// Global/user volume accumulator seeds
const GLOBAL_VOL_SEED = Buffer.from("global_volume_accumulator")
const USER_VOL_SEED = Buffer.from("user_volume_accumulator")

// Pump Fees: fee_config PDA = ["fee_config", CONFIG_PROGRAM_ID] on the Fees program
const FEE_CONFIG_SEED = Buffer.from("fee_config")

// Defaults from docs (safe fallback; caller can override)
const DEFAULT_PUMP_FEE_RECIPIENT = new PublicKey("62qc2CNXwrYqQScmEdiZFFAnJR262PxWEuNQtxfafNgV")

async function ensureAtaInstruction(
  connection: Connection,
  owner: PublicKey,
  mint: PublicKey,
  payer: PublicKey
): Promise<{ ata: PublicKey; createIx?: any }> {
  const ata = await getAssociatedTokenAddress(mint, owner, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
  const cacheKey = `${owner.toBase58()}-${mint.toBase58()}`
  if (ataExistsCache.get(cacheKey) === true) return { ata }
  const info = await connection.getAccountInfo(ata)
  if (info) {
    ataExistsCache.set(cacheKey, true)
    return { ata }
  }
  return { ata, createIx: createAssociatedTokenAccountInstruction(payer, ata, owner, mint, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID) }
}

function deriveEventAuthority(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([EVENT_AUTH_SEED], programId)
  return pda
}

function deriveGlobalVolumeAccumulator(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([GLOBAL_VOL_SEED], programId)
  return pda
}

function deriveUserVolumeAccumulator(programId: PublicKey, user: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([USER_VOL_SEED, user.toBuffer()], programId)
  return pda
}

function derivePumpCreatorVault(creator: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("creator-valt").slice(0, 12), Buffer.from("creator-vault").slice(0, 13), Buffer.from([])], PUMP_PROGRAM_ID)
  // The above is a sentinel; we compute properly next line. Keep types happy.
  const seeds = [Buffer.from("creator-vault"), creator.toBuffer()]
  const [vault] = PublicKey.findProgramAddressSync(seeds, PUMP_PROGRAM_ID)
  return vault
}

function derivePumpFeesConfig(configProgramId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([FEE_CONFIG_SEED, configProgramId.toBuffer()], PUMP_FEES_PROGRAM_ID)
  return pda
}

function buildComputeBudgetIxs(priorityFeeMicrolamports?: number) {
  const ixs: any[] = []
  if (priorityFeeMicrolamports && priorityFeeMicrolamports > 0) {
    ixs.push(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }))
    ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Math.floor(priorityFeeMicrolamports) }))
  }
  return ixs
}

async function getBlockhashCached(connection: Connection): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  const now = Date.now()
  if (blockhashCache && now < blockhashCache.expiresAtMs) {
    return blockhashCache.value
  }
  const res = await connection.getLatestBlockhash("processed")
  blockhashCache = { value: res, expiresAtMs: now + BLOCKHASH_TTL_MS }
  return res
}

export async function warmPumpGlobalCache(heliusApiKey: string): Promise<void> {
  if (pumpGlobalFeeRecipientCache) return
  const connection = getConnection(heliusApiKey)
  const info = await connection.getAccountInfo(PUMP_GLOBAL_PDA, "processed")
  if (!info) return
  const global = decodeGlobalAccount(info.data as Uint8Array)
  pumpGlobalFeeRecipientCache = global.feeRecipient
}

export function getCachedPumpFeeRecipient(): string | null {
  try {
    return pumpGlobalFeeRecipientCache ? pumpGlobalFeeRecipientCache.toBase58() : null
  } catch {
    return null
  }
}

export async function warmAmmPoolCache(args: { mint: string; heliusApiKey: string }): Promise<void> {
  const { mint, heliusApiKey } = args
  const connection = getConnection(heliusApiKey)
  const baseMint = new PublicKey(mint)
  const pool = deriveCanonicalPumpPoolPda({ mint: baseMint, quoteMint: WSOL_MINT })
  const key = pool.toBase58()
  if (ammPoolInfoCache.has(key)) return
  try {
    const poolInfo = await connection.getAccountInfo(pool, "processed")
    if (poolInfo?.data) {
      const { decodePoolAccount, deriveAmmCoinCreatorVaultAuthority } = await import("@/lib/pumpfun")
      const poolAcc = decodePoolAccount(poolInfo.data as Uint8Array)
      if (poolAcc.coinCreator) {
        const auth = deriveAmmCoinCreatorVaultAuthority(poolAcc.coinCreator)
        const ata = await getAssociatedTokenAddress(WSOL_MINT, auth, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
        ammPoolInfoCache.set(key, { coinCreatorVaultAta: ata, coinCreatorVaultAuthority: auth })
        return
      }
    }
  } catch {}
  ammPoolInfoCache.set(key, { coinCreatorVaultAta: null, coinCreatorVaultAuthority: null })
}

export async function warmBlockhash(heliusApiKey: string): Promise<void> {
  const connection = getConnection(heliusApiKey)
  await getBlockhashCached(connection)
}

// Pre-warm high-level trade state (sim parity) so builders can be instant
export async function prewarmPumpBuyState(args: { heliusApiKey: string; mint: string; user: PublicKey; ttlMs?: number }): Promise<void> {
  const { heliusApiKey, mint, user, ttlMs = DEFAULT_CACHE_TTL_MS } = args
  const { pump } = getSdkClients(heliusApiKey)
  const mintPk = new PublicKey(mint)
  await Promise.all([
    fetchPumpGlobalCached(pump, ttlMs),
    fetchPumpBuyStateCached(pump, mintPk, user, ttlMs),
  ])
}

export async function prewarmPumpSellState(args: { heliusApiKey: string; mint: string; user: PublicKey; ttlMs?: number }): Promise<void> {
  const { heliusApiKey, mint, user, ttlMs = DEFAULT_CACHE_TTL_MS } = args
  const { pump } = getSdkClients(heliusApiKey)
  const mintPk = new PublicKey(mint)
  await Promise.all([
    fetchPumpGlobalCached(pump, ttlMs),
    fetchPumpSellStateCached(pump, mintPk, user, ttlMs),
  ])
}

export async function prewarmAmmSwapState(args: { heliusApiKey: string; mint: string; user: PublicKey; ttlMs?: number }): Promise<void> {
  const { heliusApiKey, mint, user, ttlMs = DEFAULT_CACHE_TTL_MS } = args
  const { amm } = getSdkClients(heliusApiKey)
  const mintPk = new PublicKey(mint)
  await fetchAmmSwapStateCached(amm, mintPk, user, ttlMs)
}

export async function buildPumpBuyTransaction(args: {
  mint: string
  user: WalletLike
  amountRaw?: bigint | number // if provided, bypass SDK math
  maxSolCostLamports?: bigint | number
  // Fast-path inputs using SDK state/math like simulate.ts
  amountSol?: number // human SOL amount; if provided we compute token amount with SDK
  slippagePercent?: number
  feeRecipient?: string
} & CommonOpts): Promise<Transaction> {
  const { mint, user, heliusApiKey } = args
  const connection = getConnection(heliusApiKey)
  const mintPk = new PublicKey(mint)
  const { pump } = getSdkClients(heliusApiKey)

  const bondingCurve = deriveBondingCurvePda(mintPk)
  let creator = curveCreatorCache.get(mint)
  const [maybeCurve, blockhash] = await Promise.all([
    creator ? Promise.resolve(null) : connection.getAccountInfo(bondingCurve, "processed"),
    getBlockhashCached(connection),
  ])
  if (!creator) {
    if (!maybeCurve) throw new Error("Bonding curve account not found")
    const curve = decodeBondingCurveAccount(maybeCurve.data as Uint8Array)
    creator = curve.creator
    curveCreatorCache.set(mint, creator)
  }
  const creatorVault = derivePumpCreatorVault(creator!)
  let feeRecipientPk: PublicKey
  if (args.feeRecipient) {
    feeRecipientPk = new PublicKey(args.feeRecipient)
  } else if (pumpGlobalFeeRecipientCache) {
    feeRecipientPk = pumpGlobalFeeRecipientCache
  } else {
    const info = await connection.getAccountInfo(PUMP_GLOBAL_PDA, "processed")
    if (!info) throw new Error("Pump Global account not found")
    const global = decodeGlobalAccount(info.data as Uint8Array)
    feeRecipientPk = global.feeRecipient
    pumpGlobalFeeRecipientCache = global.feeRecipient
  }

  const [associatedBondingCurve, userAtaInfo] = await Promise.all([
    getAssociatedTokenAddress(mintPk, bondingCurve, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    ensureAtaInstruction(connection, user.publicKey, mintPk, user.publicKey),
  ])

  const associatedUser = userAtaInfo.ata
  const createUserAtaIx = userAtaInfo.createIx

  // Ensure associatedBondingCurve ATA exists (program does not include associatedTokenProgram in metas for buy)
  const assocBondingInfo = await connection.getAccountInfo(associatedBondingCurve, "processed")
  const maybeCreateAssocBondingIx = !assocBondingInfo
    ? createAssociatedTokenAccountInstruction(
        user.publicKey,
        associatedBondingCurve,
        bondingCurve,
        mintPk,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID
      )
    : undefined

  const globalVol = deriveGlobalVolumeAccumulator(PUMP_PROGRAM_ID)
  const userVol = deriveUserVolumeAccumulator(PUMP_PROGRAM_ID, user.publicKey)
  const eventAuthority = deriveEventAuthority(PUMP_PROGRAM_ID)
  const feeConfig = derivePumpFeesConfig(PUMP_PROGRAM_ID)

  const keys = [
    { pubkey: PUMP_GLOBAL_PDA, isSigner: false, isWritable: false },
    { pubkey: feeRecipientPk, isSigner: false, isWritable: true },
    { pubkey: mintPk, isSigner: false, isWritable: false },
    { pubkey: bondingCurve, isSigner: false, isWritable: true },
    { pubkey: associatedBondingCurve, isSigner: false, isWritable: true },
    { pubkey: associatedUser, isSigner: false, isWritable: true },
    { pubkey: user.publicKey, isSigner: true, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: creatorVault, isSigner: false, isWritable: true },
    { pubkey: eventAuthority, isSigner: false, isWritable: false },
    { pubkey: PUMP_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: globalVol, isSigner: false, isWritable: true },
    { pubkey: userVol, isSigner: false, isWritable: true },
    { pubkey: feeConfig, isSigner: false, isWritable: false },
    { pubkey: PUMP_FEES_PROGRAM_ID, isSigner: false, isWritable: false },
  ]

  // Compute precise amounts like simulate.ts when amountSol is provided
  let data: Buffer
  if (typeof args.amountSol === "number" && isFinite(args.amountSol) && args.amountSol > 0) {
    const ttlMs = DEFAULT_CACHE_TTL_MS
    const [{ global }, { bondingCurveAccountInfo, bondingCurve: curve, associatedUserAccountInfo }] = await Promise.all([
      fetchPumpGlobalCached(pump, ttlMs),
      fetchPumpBuyStateCached(pump, mintPk, user.publicKey, ttlMs),
    ])
    const solLamports = new BN(Math.floor(args.amountSol * 1_000_000_000))
    const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig: null, mintSupply: curve.tokenTotalSupply, bondingCurve: curve, amount: solLamports })
    const slippage = Math.max(0, Number(args.slippagePercent ?? 1))
    // build ixs via SDK, then wrap in our Transaction with CU budget and cached blockhash
    const ixs = await pump.buyInstructions({ global, bondingCurveAccountInfo, bondingCurve: curve, associatedUserAccountInfo, mint: mintPk, user: user.publicKey, solAmount: solLamports, amount, slippage })
    const tx = new Transaction()
    buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
    if (userAtaInfo.createIx) tx.add(userAtaInfo.createIx)
    ixs.forEach((ix) => tx.add(ix))
    tx.feePayer = user.publicKey
    tx.recentBlockhash = blockhash.blockhash
    return tx
  } else {
    if (args.amountRaw == null || args.maxSolCostLamports == null) throw new Error("amountRaw and maxSolCostLamports required when amountSol not provided")
    data = Buffer.concat([
      Buffer.from(PUMP_IX.buy),
      u64LE(args.amountRaw),
      u64LE(args.maxSolCostLamports),
      boolU8(false),
    ])
  }

  const ix = new TransactionInstruction({ keys, programId: PUMP_PROGRAM_ID, data })

  const tx = new Transaction()
  buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
  if (createUserAtaIx) tx.add(createUserAtaIx)
  if (maybeCreateAssocBondingIx) tx.add(maybeCreateAssocBondingIx)
  tx.add(ix)
  tx.feePayer = user.publicKey
  tx.recentBlockhash = blockhash.blockhash
  return tx
}

export async function buildPumpSellTransaction(args: {
  mint: string
  user: WalletLike
  amountRaw?: bigint | number // if provided, bypass SDK math
  minSolOutputLamports?: bigint | number
  // Fast-path using SDK amounts like simulate.ts
  amountTokensRaw?: bigint | number // base amount in raw for AMM or curve
  slippagePercent?: number
  feeRecipient?: string
} & CommonOpts): Promise<Transaction> {
  const { mint, user, heliusApiKey } = args
  const connection = getConnection(heliusApiKey)
  const mintPk = new PublicKey(mint)
  const { pump } = getSdkClients(heliusApiKey)

  const bondingCurve = deriveBondingCurvePda(mintPk)
  let creator = curveCreatorCache.get(mint)
  const [maybeCurve, blockhash] = await Promise.all([
    creator ? Promise.resolve(null) : connection.getAccountInfo(bondingCurve, "processed"),
    getBlockhashCached(connection),
  ])
  if (!creator) {
    if (!maybeCurve) throw new Error("Bonding curve account not found")
    const curve = decodeBondingCurveAccount(maybeCurve.data as Uint8Array)
    creator = curve.creator
    curveCreatorCache.set(mint, creator)
  }
  const creatorVault = derivePumpCreatorVault(creator!)
  let feeRecipientPk: PublicKey
  if (args.feeRecipient) {
    feeRecipientPk = new PublicKey(args.feeRecipient)
  } else if (pumpGlobalFeeRecipientCache) {
    feeRecipientPk = pumpGlobalFeeRecipientCache
  } else {
    const info = await connection.getAccountInfo(PUMP_GLOBAL_PDA, "processed")
    if (!info) throw new Error("Pump Global account not found")
    const global = decodeGlobalAccount(info.data as Uint8Array)
    feeRecipientPk = global.feeRecipient
    pumpGlobalFeeRecipientCache = global.feeRecipient
  }

  const [associatedBondingCurve, userAtaInfo] = await Promise.all([
    getAssociatedTokenAddress(mintPk, bondingCurve, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    ensureAtaInstruction(connection, user.publicKey, mintPk, user.publicKey),
  ])

  const associatedUser = userAtaInfo.ata
  const createUserAtaIx = userAtaInfo.createIx

  const eventAuthority = deriveEventAuthority(PUMP_PROGRAM_ID)
  const feeConfig = derivePumpFeesConfig(PUMP_PROGRAM_ID)

  const keys = [
    { pubkey: PUMP_GLOBAL_PDA, isSigner: false, isWritable: false },
    { pubkey: feeRecipientPk, isSigner: false, isWritable: true },
    { pubkey: mintPk, isSigner: false, isWritable: false },
    { pubkey: bondingCurve, isSigner: false, isWritable: true },
    { pubkey: associatedBondingCurve, isSigner: false, isWritable: true },
    { pubkey: associatedUser, isSigner: false, isWritable: true },
    { pubkey: user.publicKey, isSigner: true, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: creatorVault, isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: eventAuthority, isSigner: false, isWritable: false },
    { pubkey: PUMP_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: feeConfig, isSigner: false, isWritable: false },
    { pubkey: PUMP_FEES_PROGRAM_ID, isSigner: false, isWritable: false },
  ]

  // Provide SDK fast-path if amountTokensRaw set; compute slippage min SOL
  let data: Buffer
  if (args.amountTokensRaw != null) {
    const ttlMs = DEFAULT_CACHE_TTL_MS
    const [{ global }, { bondingCurveAccountInfo, bondingCurve: curve }] = await Promise.all([
      fetchPumpGlobalCached(pump, ttlMs),
      fetchPumpSellStateCached(pump, mintPk, user.publicKey, ttlMs),
    ])
    const amountIn = new BN(typeof args.amountTokensRaw === "number" ? Math.floor(args.amountTokensRaw) : (args.amountTokensRaw as any))
    const solAmount = getSellSolAmountFromTokenAmount({ global, feeConfig: null, mintSupply: curve.tokenTotalSupply, bondingCurve: curve, amount: amountIn })
    const slippage = Math.max(0, Number(args.slippagePercent ?? 1))
    const ixs = await pump.sellInstructions({ global, bondingCurveAccountInfo, bondingCurve: curve, mint: mintPk, user: user.publicKey, amount: amountIn, solAmount, slippage })
    const tx = new Transaction()
    buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
    if (createUserAtaIx) tx.add(createUserAtaIx)
    ixs.forEach((ix) => tx.add(ix))
    tx.feePayer = user.publicKey
    tx.recentBlockhash = blockhash.blockhash
    return tx
  } else {
    if (args.amountRaw == null || args.minSolOutputLamports == null) throw new Error("amountRaw and minSolOutputLamports required when amountTokensRaw not provided")
    data = Buffer.concat([
      Buffer.from(PUMP_IX.sell),
      u64LE(args.amountRaw),
      u64LE(args.minSolOutputLamports),
    ])
  }

  const ix = new TransactionInstruction({ keys, programId: PUMP_PROGRAM_ID, data })
  const tx = new Transaction()
  buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
  if (createUserAtaIx) tx.add(createUserAtaIx)
  tx.add(ix)
  tx.feePayer = user.publicKey
  tx.recentBlockhash = blockhash.blockhash
  return tx
}

export async function buildPumpAmmBuyTransaction(args: {
  mint: string // base mint
  user: WalletLike
  baseAmountOutRaw?: bigint | number
  maxQuoteAmountInLamports?: bigint | number
  // SDK fast-path like simulate.ts
  amountSol?: number
  slippagePercent?: number
  protocolFeeRecipient?: string
} & CommonOpts): Promise<Transaction> {
  const { mint, user, heliusApiKey } = args
  const protocolFeeRecipient = new PublicKey(args.protocolFeeRecipient ?? DEFAULT_PUMP_FEE_RECIPIENT)
  const connection = getConnection(heliusApiKey)
  const baseMint = new PublicKey(mint)
  const quoteMint = WSOL_MINT
  const { amm } = getSdkClients(heliusApiKey)

  const pool = deriveCanonicalPumpPoolPda({ mint: baseMint, quoteMint })
  const blockhash = await getBlockhashCached(connection)

  // User token accounts
  const [userBaseAtaInfo, userQuoteAtaInfo] = await Promise.all([
    ensureAtaInstruction(connection, user.publicKey, baseMint, user.publicKey),
    ensureAtaInstruction(connection, user.publicKey, quoteMint, user.publicKey),
  ])

  // Pool token accounts (deterministic ATAs owned by pool) with cache
  const poolKey = pool.toBase58()
  let cached = poolAtaCache.get(poolKey)
  let poolBaseAta: PublicKey
  let poolQuoteAta: PublicKey
  if (cached) {
    poolBaseAta = cached.baseAta
    poolQuoteAta = cached.quoteAta
  } else {
    poolBaseAta = await getAssociatedTokenAddress(baseMint, pool, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
    poolQuoteAta = await getAssociatedTokenAddress(quoteMint, pool, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
    poolAtaCache.set(poolKey, { baseAta: poolBaseAta, quoteAta: poolQuoteAta })
  }

  // AMM-specific PDAs
  const eventAuthority = deriveEventAuthority(PUMP_AMM_PROGRAM_ID)
  const globalConfig = deriveAmmGlobalConfigPda()
  const globalVol = deriveGlobalVolumeAccumulator(PUMP_AMM_PROGRAM_ID)
  const userVol = deriveUserVolumeAccumulator(PUMP_AMM_PROGRAM_ID, user.publicKey)
  const feeConfig = derivePumpFeesConfig(PUMP_AMM_PROGRAM_ID)

  const protocolFeeRecipientTokenAccount = await getAssociatedTokenAddress(
    quoteMint,
    protocolFeeRecipient,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  )

  // Try fetch pool account to include optional coin creator fee metas when present
  let coinCreatorVaultAta: PublicKey | null = null
  let coinCreatorVaultAuthority: PublicKey | null = null
  try {
    const key = pool.toBase58()
    const cached = ammPoolInfoCache.get(key)
    if (cached) {
      coinCreatorVaultAta = cached.coinCreatorVaultAta
      coinCreatorVaultAuthority = cached.coinCreatorVaultAuthority
    } else {
      const poolInfo = await connection.getAccountInfo(pool, "processed")
      if (poolInfo?.data) {
        const { decodePoolAccount, deriveAmmCoinCreatorVaultAuthority } = await import("@/lib/pumpfun")
        const poolAcc = decodePoolAccount(poolInfo.data as Uint8Array)
        if (poolAcc.coinCreator) {
          coinCreatorVaultAuthority = deriveAmmCoinCreatorVaultAuthority(poolAcc.coinCreator)
          coinCreatorVaultAta = await getAssociatedTokenAddress(
            quoteMint,
            coinCreatorVaultAuthority,
            true,
            TOKEN_PROGRAM_ID,
            ASSOCIATED_TOKEN_PROGRAM_ID
          )
        }
      }
      ammPoolInfoCache.set(key, { coinCreatorVaultAta, coinCreatorVaultAuthority })
    }
  } catch {}

  const keys = [
    { pubkey: pool, isSigner: false, isWritable: false },
    { pubkey: user.publicKey, isSigner: true, isWritable: true },
    { pubkey: deriveGlobalVolumeAccumulator(PUMP_AMM_PROGRAM_ID), isSigner: false, isWritable: false }, // globalConfig in IDL, but not needed for core math; keeping order similar to IDL is key, but we keep program-specified order below
  ]

  // Rebuild precise account metas in IDL order
  const orderedKeys = [
    { pubkey: pool, isSigner: false, isWritable: false },
    { pubkey: user.publicKey, isSigner: true, isWritable: true },
    { pubkey: globalConfig, isSigner: false, isWritable: false },
    { pubkey: baseMint, isSigner: false, isWritable: false },
    { pubkey: quoteMint, isSigner: false, isWritable: false },
    { pubkey: userBaseAtaInfo.ata, isSigner: false, isWritable: true },
    { pubkey: userQuoteAtaInfo.ata, isSigner: false, isWritable: true },
    { pubkey: poolBaseAta, isSigner: false, isWritable: true },
    { pubkey: poolQuoteAta, isSigner: false, isWritable: true },
    { pubkey: protocolFeeRecipient, isSigner: false, isWritable: false },
    { pubkey: protocolFeeRecipientTokenAccount, isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // baseTokenProgram
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false }, // quoteTokenProgram
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: eventAuthority, isSigner: false, isWritable: false },
    { pubkey: PUMP_AMM_PROGRAM_ID, isSigner: false, isWritable: false },
  ]
  // Insert coin creator metas if present (just after program, before volume/fees)
  const tailKeys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = []
  if (coinCreatorVaultAuthority && coinCreatorVaultAta) {
    tailKeys.push({ pubkey: coinCreatorVaultAta, isSigner: false, isWritable: true })
    tailKeys.push({ pubkey: coinCreatorVaultAuthority, isSigner: false, isWritable: false })
  }
  tailKeys.push({ pubkey: globalVol, isSigner: false, isWritable: true })
  tailKeys.push({ pubkey: userVol, isSigner: false, isWritable: true })
  tailKeys.push({ pubkey: feeConfig, isSigner: false, isWritable: false })
  tailKeys.push({ pubkey: PUMP_FEES_PROGRAM_ID, isSigner: false, isWritable: false })
  const finalKeys = orderedKeys.concat(tailKeys)

  // Fast path: derive precise ixs via SDK when amountSol provided
  let directIxData: Buffer | null = null
  if (typeof args.amountSol === "number" && isFinite(args.amountSol) && args.amountSol > 0) {
    const ttlMs = DEFAULT_CACHE_TTL_MS
    const { swapState } = await fetchAmmSwapStateCached(amm, baseMint, user.publicKey, ttlMs)
    const solLamports = new BN(Math.floor(args.amountSol * 1_000_000_000))
    const slippage = Math.max(0, Number(args.slippagePercent ?? 1))
    const ixs = await amm.buyQuoteInput(swapState, solLamports, slippage)
    const tx = new Transaction()
    buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
    if (userBaseAtaInfo.createIx) tx.add(userBaseAtaInfo.createIx)
    if (userQuoteAtaInfo.createIx) tx.add(userQuoteAtaInfo.createIx)
    ixs.forEach((ix) => tx.add(ix))
    tx.feePayer = user.publicKey
    tx.recentBlockhash = blockhash.blockhash
    return tx
  }
  if (args.baseAmountOutRaw == null || args.maxQuoteAmountInLamports == null) throw new Error("baseAmountOutRaw and maxQuoteAmountInLamports required when amountSol not provided")
  const data = Buffer.concat([
    Buffer.from(AMM_IX.buy),
    u64LE(args.baseAmountOutRaw),
    u64LE(args.maxQuoteAmountInLamports),
    boolU8(false),
  ])

  const ix = new TransactionInstruction({ keys: finalKeys, programId: PUMP_AMM_PROGRAM_ID, data })
  const tx = new Transaction()
  buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
  if (userBaseAtaInfo.createIx) tx.add(userBaseAtaInfo.createIx)
  if (userQuoteAtaInfo.createIx) tx.add(userQuoteAtaInfo.createIx)
  tx.add(ix)
  tx.feePayer = user.publicKey
  tx.recentBlockhash = blockhash.blockhash
  return tx
}

export async function buildPumpAmmSellTransaction(args: {
  mint: string // base mint
  user: WalletLike
  baseAmountInRaw?: bigint | number
  minQuoteAmountOutLamports?: bigint | number
  // SDK fast-path
  amountTokensRaw?: bigint | number
  slippagePercent?: number
  protocolFeeRecipient?: string
} & CommonOpts): Promise<Transaction> {
  const { mint, user, heliusApiKey } = args
  const protocolFeeRecipient = new PublicKey(args.protocolFeeRecipient ?? DEFAULT_PUMP_FEE_RECIPIENT)
  const connection = getConnection(heliusApiKey)
  const baseMint = new PublicKey(mint)
  const quoteMint = WSOL_MINT
  const { amm } = getSdkClients(heliusApiKey)
  const pool = deriveCanonicalPumpPoolPda({ mint: baseMint, quoteMint })
  const blockhash = await getBlockhashCached(connection)

  const [userBaseAtaInfo, userQuoteAtaInfo] = await Promise.all([
    ensureAtaInstruction(connection, user.publicKey, baseMint, user.publicKey),
    ensureAtaInstruction(connection, user.publicKey, quoteMint, user.publicKey),
  ])
  const poolKey = pool.toBase58()
  let cached = poolAtaCache.get(poolKey)
  let poolBaseAta: PublicKey
  let poolQuoteAta: PublicKey
  if (cached) {
    poolBaseAta = cached.baseAta
    poolQuoteAta = cached.quoteAta
  } else {
    poolBaseAta = await getAssociatedTokenAddress(baseMint, pool, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
    poolQuoteAta = await getAssociatedTokenAddress(quoteMint, pool, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
    poolAtaCache.set(poolKey, { baseAta: poolBaseAta, quoteAta: poolQuoteAta })
  }

  const eventAuthority = deriveEventAuthority(PUMP_AMM_PROGRAM_ID)
  const globalConfig = deriveAmmGlobalConfigPda()
  const globalVol = deriveGlobalVolumeAccumulator(PUMP_AMM_PROGRAM_ID)
  const userVol = deriveUserVolumeAccumulator(PUMP_AMM_PROGRAM_ID, user.publicKey)
  const feeConfig = derivePumpFeesConfig(PUMP_AMM_PROGRAM_ID)

  const protocolFeeRecipientTokenAccount = await getAssociatedTokenAddress(
    quoteMint,
    protocolFeeRecipient,
    true,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  )

  const keys = [
    { pubkey: pool, isSigner: false, isWritable: false },
    { pubkey: user.publicKey, isSigner: true, isWritable: true },
    { pubkey: globalConfig, isSigner: false, isWritable: false },
    { pubkey: baseMint, isSigner: false, isWritable: false },
    { pubkey: quoteMint, isSigner: false, isWritable: false },
    { pubkey: userBaseAtaInfo.ata, isSigner: false, isWritable: true },
    { pubkey: userQuoteAtaInfo.ata, isSigner: false, isWritable: true },
    { pubkey: poolBaseAta, isSigner: false, isWritable: true },
    { pubkey: poolQuoteAta, isSigner: false, isWritable: true },
    { pubkey: protocolFeeRecipient, isSigner: false, isWritable: false },
    { pubkey: protocolFeeRecipientTokenAccount, isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: eventAuthority, isSigner: false, isWritable: false },
    { pubkey: PUMP_AMM_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: feeConfig, isSigner: false, isWritable: false },
    { pubkey: PUMP_FEES_PROGRAM_ID, isSigner: false, isWritable: false },
  ]

  // SDK path when amountTokensRaw given
  if (args.amountTokensRaw != null) {
    const ttlMs = DEFAULT_CACHE_TTL_MS
    const { swapState } = await fetchAmmSwapStateCached(amm, baseMint, user.publicKey, ttlMs)
    const amountIn = new BN(typeof args.amountTokensRaw === "number" ? Math.floor(args.amountTokensRaw) : (args.amountTokensRaw as any))
    const slippage = Math.max(0, Number(args.slippagePercent ?? 1))
    const ixs = await amm.sellBaseInput(swapState, amountIn, slippage)
    const tx = new Transaction()
    buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
    if (userBaseAtaInfo.createIx) tx.add(userBaseAtaInfo.createIx)
    if (userQuoteAtaInfo.createIx) tx.add(userQuoteAtaInfo.createIx)
    ixs.forEach((ix) => tx.add(ix))
    tx.feePayer = user.publicKey
    tx.recentBlockhash = blockhash.blockhash
    return tx
  }
  if (args.baseAmountInRaw == null || args.minQuoteAmountOutLamports == null) throw new Error("baseAmountInRaw and minQuoteAmountOutLamports required when amountTokensRaw not provided")
  const data = Buffer.concat([
    Buffer.from(AMM_IX.sell),
    u64LE(args.baseAmountInRaw),
    u64LE(args.minQuoteAmountOutLamports),
  ])

  const ix = new TransactionInstruction({ keys, programId: PUMP_AMM_PROGRAM_ID, data })
  const tx = new Transaction()
  buildComputeBudgetIxs(args.priorityFeeMicrolamports).forEach((i) => tx.add(i))
  if (userBaseAtaInfo.createIx) tx.add(userBaseAtaInfo.createIx)
  if (userQuoteAtaInfo.createIx) tx.add(userQuoteAtaInfo.createIx)
  tx.add(ix)
  tx.feePayer = user.publicKey
  tx.recentBlockhash = blockhash.blockhash
  return tx
}

// Optional warm-up helpers
export async function warmPumpCurveCache(args: { mint: string; heliusApiKey: string }): Promise<void> {
  const { mint, heliusApiKey } = args
  if (curveCreatorCache.has(mint)) return
  const connection = getConnection(heliusApiKey)
  const mintPk = new PublicKey(mint)
  const bondingCurve = deriveBondingCurvePda(mintPk)
  const info = await connection.getAccountInfo(bondingCurve, "confirmed")
  if (!info) return
  const curve = decodeBondingCurveAccount(info.data as Uint8Array)
  curveCreatorCache.set(mint, curve.creator)
}

export async function warmAtaCache(args: { owner: PublicKey; mint: string; heliusApiKey: string }): Promise<void> {
  const { owner, mint, heliusApiKey } = args
  const key = `${owner.toBase58()}-${mint}`
  if (ataExistsCache.get(key) === true) return
  const connection = getConnection(heliusApiKey)
  const ata = await getAssociatedTokenAddress(new PublicKey(mint), owner, true, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID)
  const info = await connection.getAccountInfo(ata)
  if (info) ataExistsCache.set(key, true)
}

export function clearPumpTxCaches(): void {
  curveCreatorCache.clear()
  ataExistsCache.clear()
  poolAtaCache.clear()
  ammPoolInfoCache.clear()
}


