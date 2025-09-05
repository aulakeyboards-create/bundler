import { Connection, PublicKey, Commitment } from "@solana/web3.js"
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, AccountLayout, MintLayout } from "@solana/spl-token"
import { WSOL_MINT as WSOL_MINT_STR } from "@/lib/constants"
import { getHeliusConnection } from "@/lib/rpc"
import { LAMPORTS_PER_SOL_BIGINT, TOKEN_DECIMALS_DEFAULT, DEFAULT_TOTAL_SUPPLY_TOKENS } from "@/lib/constants"

// Pump.fun program IDs from references
// Pump program → bonding curve state and migration
export const PUMP_PROGRAM_ID = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P")
// Pump AMM (PumpSwap)
export const PUMP_AMM_PROGRAM_ID = new PublicKey("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA")
// Pump Fees program (not strictly needed for subscriptions)
export const PUMP_FEES_PROGRAM_ID = new PublicKey("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ")

// Canonical WSOL mint from references
export const WSOL_MINT = new PublicKey(WSOL_MINT_STR)

// Global config PDA (from docs)
export const PUMP_GLOBAL_PDA = new PublicKey("4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf")

export type BondingCurveAccount = {
  virtualTokenReserves: bigint
  virtualSolReserves: bigint
  realTokenReserves: bigint
  realSolReserves: bigint
  tokenTotalSupply: bigint
  complete: boolean
  creator: PublicKey
}

export type GlobalAccount = {
  feeRecipient: PublicKey
  initialVirtualTokenReserves: bigint
  initialVirtualSolReserves: bigint
  initialRealTokenReserves: bigint
  tokenTotalSupply: bigint
  feeBasisPoints: bigint
}

export type PoolAccount = {
  creator: PublicKey
  baseMint: PublicKey
  quoteMint: PublicKey
  lpMint: PublicKey
  poolBaseTokenAccount: PublicKey
  poolQuoteTokenAccount: PublicKey
  lpSupply: bigint
  coinCreator?: PublicKey
}

export type AmmSnapshot = {
  pool: PublicKey
  baseMint: PublicKey
  quoteMint: PublicKey
  baseDecimals: number
  quoteDecimals: number
  baseAmountRaw: bigint
  quoteAmountRaw: bigint
}

export type CurveSnapshot = {
  bondingCurve: PublicKey
  virtualTokenReserves: bigint
  virtualSolReserves: bigint
  realTokenReserves: bigint
  realSolReserves: bigint
  tokenTotalSupply: bigint
  complete: boolean
}

export type LiveMetrics = {
  source: "bonding_curve" | "amm_pool"
  mint: string
  priceSol: number
  marketCapSol: number
  priceUsd?: number
  marketCapUsd?: number
  progressPercent?: number
  curve?: CurveSnapshot
  amm?: AmmSnapshot
}

export type SubscribeOptions = {
  heliusApiKey: string
  commitment?: Commitment
  includeUsd?: boolean
  fetchSolUsd?: () => Promise<number>
}

const LAMPORTS_PER_SOL = LAMPORTS_PER_SOL_BIGINT

function getConnection(heliusApiKey: string, commitment: Commitment = "confirmed"): Connection {
  return getHeliusConnection(heliusApiKey, commitment)
}

function getU64(data: Uint8Array, offset: number): bigint {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  return view.getBigUint64(offset, true)
}

function getPubkey(data: Uint8Array, offset: number): PublicKey {
  return new PublicKey(data.slice(offset, offset + 32))
}

export function decodeBondingCurveAccount(data: Uint8Array): BondingCurveAccount {
  // Anchor account layout: 8-byte discriminator, then fields in order
  let o = 8
  const virtualTokenReserves = getU64(data, o); o += 8
  const virtualSolReserves = getU64(data, o); o += 8
  const realTokenReserves = getU64(data, o); o += 8
  const realSolReserves = getU64(data, o); o += 8
  const tokenTotalSupply = getU64(data, o); o += 8
  const complete = !!data[o]; o += 1
  const creator = getPubkey(data, o); o += 32
  return {
    virtualTokenReserves,
    virtualSolReserves,
    realTokenReserves,
    realSolReserves,
    tokenTotalSupply,
    complete,
    creator,
  }
}

export function decodeGlobalAccount(data: Uint8Array): GlobalAccount {
  // We only parse the fields we need; respect field ordering from references
  let o = 8 // discriminator
  o += 1 // initialized: bool
  o += 32 // authority
  const feeRecipient = getPubkey(data, o); o += 32
  const initialVirtualTokenReserves = getU64(data, o); o += 8
  const initialVirtualSolReserves = getU64(data, o); o += 8
  const initialRealTokenReserves = getU64(data, o); o += 8
  const tokenTotalSupply = getU64(data, o); o += 8
  const feeBasisPoints = getU64(data, o); o += 8
  return {
    feeRecipient,
    initialVirtualTokenReserves,
    initialVirtualSolReserves,
    initialRealTokenReserves,
    tokenTotalSupply,
    feeBasisPoints,
  }
}

export function decodePoolAccount(data: Uint8Array): PoolAccount {
  let o = 8 // discriminator
  o += 1 // bump
  o += 2 // index (u16)
  const creator = getPubkey(data, o); o += 32
  const baseMint = getPubkey(data, o); o += 32
  const quoteMint = getPubkey(data, o); o += 32
  const lpMint = getPubkey(data, o); o += 32
  const poolBaseTokenAccount = getPubkey(data, o); o += 32
  const poolQuoteTokenAccount = getPubkey(data, o); o += 32
  const lpSupply = getU64(data, o); o += 8
  let coinCreator: PublicKey | undefined
  try {
    if ((data.length - o) >= 32) {
      coinCreator = getPubkey(data, o); o += 32
    }
  } catch {}
  return { creator, baseMint, quoteMint, lpMint, poolBaseTokenAccount, poolQuoteTokenAccount, lpSupply, coinCreator }
}

export function deriveBondingCurvePda(mint: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), mint.toBuffer()], PUMP_PROGRAM_ID)
  return pda
}

export function derivePoolAuthorityPda(mint: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("pool-authority"), mint.toBuffer()], PUMP_PROGRAM_ID)
  return pda
}

export function deriveCanonicalPumpPoolPda(args: { mint: PublicKey; quoteMint?: PublicKey }): PublicKey {
  const { mint, quoteMint = WSOL_MINT } = args
  const poolAuthority = derivePoolAuthorityPda(mint)
  // index is u16 little-endian = 0x0000
  const indexSeed = Buffer.from([0, 0])
  const [pool] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool"), indexSeed, poolAuthority.toBuffer(), mint.toBuffer(), quoteMint.toBuffer()],
    PUMP_AMM_PROGRAM_ID
  )
  return pool
}

export function deriveAmmGlobalConfigPda(): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("global_config")], PUMP_AMM_PROGRAM_ID)
  return pda
}

export function deriveAmmCoinCreatorVaultAuthority(coinCreator: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("creator_vault"), coinCreator.toBuffer()], PUMP_AMM_PROGRAM_ID)
  return pda
}

// Pump program creator vault PDA (centralized for reuse)
export function derivePumpCreatorVault(creator: PublicKey): PublicKey {
  const seeds = [Buffer.from("creator-vault"), creator.toBuffer()]
  const [vault] = PublicKey.findProgramAddressSync(seeds, PUMP_PROGRAM_ID)
  return vault
}

// --- Shared PDAs used across programs (centralized for reuse) ---
const EVENT_AUTH_SEED = Buffer.from("__event_authority")
const GLOBAL_VOL_SEED = Buffer.from("global_volume_accumulator")
const USER_VOL_SEED = Buffer.from("user_volume_accumulator")
const FEE_CONFIG_SEED = Buffer.from("fee_config")

export function deriveEventAuthority(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([EVENT_AUTH_SEED], programId)
  return pda
}

export function deriveGlobalVolumeAccumulator(programId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([GLOBAL_VOL_SEED], programId)
  return pda
}

export function deriveUserVolumeAccumulator(programId: PublicKey, user: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([USER_VOL_SEED, user.toBuffer()], programId)
  return pda
}

export function derivePumpFeesConfig(configProgramId: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync([FEE_CONFIG_SEED, configProgramId.toBuffer()], PUMP_FEES_PROGRAM_ID)
  return pda
}

function bigintToNumber(x: bigint, divisor: bigint): number {
  // Returns Number(x / divisor) with fractional part preserved using JS number division
  const asNumber = Number(x) / Number(divisor)
  return asNumber
}

function computeCurvePriceSolPerToken(curve: BondingCurveAccount): number {
  // price = (vs / 1e9) / (vt / 1e6) = (vs / vt) / 1e3
  if (curve.virtualTokenReserves === BigInt(0)) return 0
  const ratio = Number(curve.virtualSolReserves) / Number(curve.virtualTokenReserves)
  return ratio / 1_000
}

function computeMarketCapSolFromPrice(priceSolPerToken: number, tokenTotalSupply: bigint): number {
  // tokenTotalSupply is in raw units (1e6). Convert to tokens and multiply by price.
  const supplyTokens = Number(tokenTotalSupply) / 1_000_000
  return priceSolPerToken * supplyTokens
}

function computeBondingProgressPercent(global: GlobalAccount, curve: BondingCurveAccount): number {
  // progress% = ((initialVirtualTokenReserves - currentVirtualTokenReserves) / initialRealTokenReserves) * 100
  const num = Number(global.initialVirtualTokenReserves - curve.virtualTokenReserves)
  const den = Number(global.initialRealTokenReserves)
  if (den <= 0) return curve.complete ? 100 : 0
  const pct = (num / den) * 100
  return Math.max(0, Math.min(100, pct))
}

async function fetchMintDecimals(connection: Connection, mint: PublicKey): Promise<number> {
  const info = await connection.getAccountInfo(mint, "confirmed")
  if (!info) return TOKEN_DECIMALS_DEFAULT
  const data = info.data instanceof Buffer ? new Uint8Array(info.data) : (info.data as Uint8Array)
  // Try to decode using MintLayout from spl-token (works for both token and token-2022)
  try {
    const mintInfo = MintLayout.decode(Buffer.from(data)) as any
    const decimals = mintInfo.decimals as number
    if (typeof decimals === "number" && decimals >= 0 && decimals <= 18) return decimals
  } catch {}
  return TOKEN_DECIMALS_DEFAULT
}

async function fetchTokenAccountAmount(connection: Connection, ata: PublicKey): Promise<bigint> {
  const info = await connection.getAccountInfo(ata, "confirmed")
  if (!info) return BigInt(0)
  const data = info.data instanceof Buffer ? info.data : Buffer.from(info.data as Uint8Array)
  const parsed = AccountLayout.decode(data) as any
  const amountStr = parsed.amount?.toString?.() ?? parsed.amount
  if (typeof amountStr === "string") return BigInt(amountStr)
  // Fallback: try BN-like
  if (parsed.amount && typeof parsed.amount === "object" && "toArrayLike" in parsed.amount) {
    const bn = (parsed.amount as any)
    const buf = Buffer.from(bn.toArrayLike(Buffer))
    return BigInt("0x" + buf.toString("hex"))
  }
  return BigInt(0)
}

export type Unsubscribe = () => Promise<void>

export async function subscribePumpfunState(args: {
  mint: string
  options: SubscribeOptions
  onUpdate: (metrics: LiveMetrics) => void
}): Promise<Unsubscribe> {
  const { mint, options, onUpdate } = args
  const { heliusApiKey, commitment = "confirmed", includeUsd = false, fetchSolUsd } = options
  const connection = getConnection(heliusApiKey, commitment)
  const mintPk = new PublicKey(mint)

  const globalAccInfo = await connection.getAccountInfo(PUMP_GLOBAL_PDA, commitment)
  if (!globalAccInfo) throw new Error("Pump Global account not found")
  const global = decodeGlobalAccount(globalAccInfo.data as Uint8Array)

  const bondingCurvePda = deriveBondingCurvePda(mintPk)

  const curveInfo = await connection.getAccountInfo(bondingCurvePda, commitment)
  if (!curveInfo) throw new Error("Bonding curve account not found for mint")
  let curve = decodeBondingCurveAccount(curveInfo.data as Uint8Array)

  const solUsd = includeUsd && fetchSolUsd ? await fetchSolUsd().catch(() => undefined) : undefined

  // Helper to emit an update from curve
  const emitCurve = () => {
    const priceSol = computeCurvePriceSolPerToken(curve)
    const marketCapSol = computeMarketCapSolFromPrice(priceSol, curve.tokenTotalSupply)
    const progressPercent = computeBondingProgressPercent(global, curve)
    const priceUsd = solUsd ? priceSol * solUsd : undefined
    const marketCapUsd = solUsd ? marketCapSol * solUsd : undefined
    const snapshot: CurveSnapshot = {
      bondingCurve: bondingCurvePda,
      virtualTokenReserves: curve.virtualTokenReserves,
      virtualSolReserves: curve.virtualSolReserves,
      realTokenReserves: curve.realTokenReserves,
      realSolReserves: curve.realSolReserves,
      tokenTotalSupply: curve.tokenTotalSupply,
      complete: curve.complete,
    }
    onUpdate({
      source: "bonding_curve",
      mint,
      priceSol,
      marketCapSol,
      priceUsd,
      marketCapUsd,
      progressPercent,
      curve: snapshot,
    })
  }

  // Emit initial curve snapshot
  emitCurve()

  // Subscribe to curve account changes
  const curveSubId = await connection.onAccountChange(bondingCurvePda, (info) => {
    curve = decodeBondingCurveAccount(info.data as Uint8Array)
    emitCurve()
  }, commitment)

  // If/when curve completes, consumer may want AMM pool metrics. We expose a secondary subscription helper.
  // The caller can also call subscribePumpAmmState directly if they only want AMM.

  return async () => {
    await connection.removeAccountChangeListener(curveSubId)
  }
}

export async function subscribePumpAmmState(args: {
  mint: string
  options: SubscribeOptions
  onUpdate: (metrics: LiveMetrics) => void
}): Promise<Unsubscribe> {
  const { mint, options, onUpdate } = args
  const { heliusApiKey, commitment = "confirmed", includeUsd = false, fetchSolUsd } = options
  const connection = getConnection(heliusApiKey, commitment)
  const mintPk = new PublicKey(mint)

  const pool = deriveCanonicalPumpPoolPda({ mint: mintPk, quoteMint: WSOL_MINT })
  const poolInfo = await connection.getAccountInfo(pool, commitment)
  if (!poolInfo) throw new Error("Pump AMM pool not found for mint (was it migrated?)")
  const poolAcc = decodePoolAccount(poolInfo.data as Uint8Array)

  // Determine decimals once (mint accounts)
  const [baseDecimals, quoteDecimals] = await Promise.all([
    fetchMintDecimals(connection, poolAcc.baseMint),
    fetchMintDecimals(connection, poolAcc.quoteMint),
  ])

  let baseAmountRaw = await fetchTokenAccountAmount(connection, poolAcc.poolBaseTokenAccount)
  let quoteAmountRaw = await fetchTokenAccountAmount(connection, poolAcc.poolQuoteTokenAccount)

  const solUsd = includeUsd && fetchSolUsd ? await fetchSolUsd().catch(() => undefined) : undefined

  const emitAmm = () => {
    // price in SOL per base token
    const quoteSol = Number(quoteAmountRaw) / 10 ** quoteDecimals
    const baseTokens = Number(baseAmountRaw) / 10 ** baseDecimals
    const priceSol = baseTokens > 0 ? quoteSol / baseTokens : 0
    // Market cap uses total token supply (1e9 tokens with 6 decimals as per references). We cannot fetch it from pool; use default 1e9 with TOKEN_DECIMALS_DEFAULT.
    const totalSupplyTokens = DEFAULT_TOTAL_SUPPLY_TOKENS
    const marketCapSol = priceSol * totalSupplyTokens
    const priceUsd = solUsd ? priceSol * solUsd : undefined
    const marketCapUsd = solUsd ? marketCapSol * solUsd : undefined
    const amm: AmmSnapshot = {
      pool,
      baseMint: poolAcc.baseMint,
      quoteMint: poolAcc.quoteMint,
      baseDecimals,
      quoteDecimals,
      baseAmountRaw,
      quoteAmountRaw,
    }
    onUpdate({ source: "amm_pool", mint, priceSol, marketCapSol, priceUsd, marketCapUsd, amm })
  }

  // Emit initial
  emitAmm()

  // Subscribe to both token accounts
  const subBase = await connection.onAccountChange(poolAcc.poolBaseTokenAccount, (info) => {
    const data = info.data instanceof Buffer ? info.data : Buffer.from(info.data as Uint8Array)
    const parsed = AccountLayout.decode(data) as any
    const amountStr = parsed.amount?.toString?.() ?? parsed.amount
    baseAmountRaw = BigInt(typeof amountStr === "string" ? amountStr : "0")
    emitAmm()
  }, commitment)

  const subQuote = await connection.onAccountChange(poolAcc.poolQuoteTokenAccount, (info) => {
    const data = info.data instanceof Buffer ? info.data : Buffer.from(info.data as Uint8Array)
    const parsed = AccountLayout.decode(data) as any
    const amountStr = parsed.amount?.toString?.() ?? parsed.amount
    quoteAmountRaw = BigInt(typeof amountStr === "string" ? amountStr : "0")
    emitAmm()
  }, commitment)

  return async () => {
    await Promise.all([
      connection.removeAccountChangeListener(subBase),
      connection.removeAccountChangeListener(subQuote),
    ])
  }
}

/**
 * Subscribe with auto-detection: if token is unbonded, stream bonding curve; when curve completes, 
 * automatically unsubscribe and start streaming AMM pool. Always computes USD market cap when possible.
 */
export async function subscribePumpfunAuto(args: {
  mint: string
  options: Omit<SubscribeOptions, "includeUsd" | "fetchSolUsd"> & {
    getSolUsd: () => Promise<number>
  }
  onUpdate: (metrics: LiveMetrics) => void
}): Promise<Unsubscribe> {
  const { mint, options, onUpdate } = args
  const { heliusApiKey, commitment = "confirmed", getSolUsd } = options
  const connection = getConnection(heliusApiKey, commitment)
  const mintPk = new PublicKey(mint)

  // Read curve once to decide which stream to start
  const bondingCurvePda = deriveBondingCurvePda(mintPk)
  const curveInfo = await connection.getAccountInfo(bondingCurvePda, commitment)
  if (!curveInfo) {
    // If no bonding curve, assume migrated and attach AMM
    const solUsd = await getSolUsd().catch(() => undefined)
    const unsub = await subscribePumpAmmState({
      mint,
      options: { heliusApiKey, commitment, includeUsd: Boolean(solUsd), fetchSolUsd: async () => (await getSolUsd()) },
      onUpdate,
    })
    return unsub
  }

  let currentUnsub: Unsubscribe | null = null
  let stopped = false

  const startCurve = async () => {
    if (stopped) return
    const solUsd = await getSolUsd().catch(() => undefined)
    currentUnsub = await subscribePumpfunState({
      mint,
      options: { heliusApiKey, commitment, includeUsd: Boolean(solUsd), fetchSolUsd: async () => (await getSolUsd()) },
      onUpdate: (m) => {
        onUpdate(m)
        if (m.source === "bonding_curve" && m.curve?.complete) {
          // Switch to AMM once complete
          void switchToAmm()
        }
      },
    })
  }

  const switchToAmm = async () => {
    if (stopped) return
    if (currentUnsub) {
      await currentUnsub().catch(() => {})
      currentUnsub = null
    }
    const solUsd = await getSolUsd().catch(() => undefined)
    currentUnsub = await subscribePumpAmmState({
      mint,
      options: { heliusApiKey, commitment, includeUsd: Boolean(solUsd), fetchSolUsd: async () => (await getSolUsd()) },
      onUpdate,
    })
  }

  // Decide initial stream by inspecting completion flag
  const curve = decodeBondingCurveAccount(curveInfo.data as Uint8Array)
  if (curve.complete) {
    await switchToAmm()
  } else {
    await startCurve()
  }

  return async () => {
    stopped = true
    if (currentUnsub) await currentUnsub().catch(() => {})
  }
}

export function curveMathFromReferences(args: {
  virtualSolReservesLamports: bigint
  virtualTokenReservesRaw: bigint
}): { priceSolPerToken: number } {
  // Reference: price = vs/vt (SOL per token), with vs in SOL units and vt in token units.
  // Our inputs are in lamports and raw token units (1e6). So: price = (vs/1e9)/(vt/1e6).
  const vs = Number(args.virtualSolReservesLamports) / 1_000_000_000
  const vt = Number(args.virtualTokenReservesRaw) / 1_000_000
  const priceSolPerToken = vt > 0 ? vs / vt : 0
  return { priceSolPerToken }
}


