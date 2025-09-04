
import "dotenv/config"
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js"
import { Agent as HttpsAgent } from "https"
import bs58 from "bs58"
import BN from "bn.js"
import { PumpSdk, getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount } from "@pump-fun/pump-sdk"
import { PumpAmmSdk, canonicalPumpPoolPda } from "@pump-fun/pump-swap-sdk"

function requireEnv(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}

function parseFlag(args: string[], key: string, defaultValue?: string): string | undefined {
  const prefix = `--${key}`
  const found = args.find((a) => a === prefix || a.startsWith(prefix + "="))
  if (!found) return defaultValue
  if (found.includes("=")) return found.split("=")[1]
  return "true"
}

function toLamports(solStr: string): BN {
  const n = Number(solStr)
  if (!isFinite(n) || n <= 0) throw new Error("SOL must be a positive number")
  return new BN(Math.floor(n * 1_000_000_000))
}

async function buildAndHandle(
  connection: Connection,
  payer: Keypair,
  instructions: any[],
  extraSigners: Keypair[] = [],
  send: boolean,
  recentBlockhash?: string,
) {
  const blockhash = recentBlockhash || (await connection.getLatestBlockhash("processed")).blockhash
  const tx = new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash })
  for (const ix of instructions) tx.add(ix)
  if (extraSigners.length) tx.partialSign(...extraSigners)
  tx.sign(payer)
  const sim = await connection.simulateTransaction(tx)
  console.log("simulate:", sim.value.err || "ok")
  if (!send) return
  if (sim.value.err) throw new Error("Simulation failed; refusing to send")
  const sig = await sendAndConfirmTransaction(connection, tx, [payer, ...extraSigners])
  console.log("signature:", sig)
}

// --- Simple in-memory caches for speed testing ---
type Cached<T> = { value: T; expiresAtMs: number }
const CACHE_TTL_DEFAULT_MS = 10000
let globalCache: Cached<any> | null = null
const buyStateCache = new Map<string, Cached<any>>()
const sellStateCache = new Map<string, Cached<any>>()
let blockhashCache: Cached<string> | null = null
const ammSwapStateCache = new Map<string, Cached<any>>()

function nowMs(): number { return Date.now() }
function nsDiffMs(startNs: bigint, endNs: bigint): number {
  return Number(endNs - startNs) / 1_000_000
}

function ms(n: number): string {
  return `${n.toFixed(2)} ms`
}

async function fetchGlobalCached(sdk: PumpSdk, ttlMs: number) {
  const t = nowMs()
  if (globalCache && t < globalCache.expiresAtMs) {
    return { global: globalCache.value, cacheHit: true }
  }
  const global = await sdk.fetchGlobal()
  globalCache = { value: global, expiresAtMs: t + ttlMs }
  return { global, cacheHit: false }
}

async function fetchBuyStateCached(sdk: PumpSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `${mint.toBase58()}|${user.toBase58()}`
  const t = nowMs()
  const cached = buyStateCache.get(key)
  if (cached && t < cached.expiresAtMs) {
    return { ...cached.value, cacheHit: true }
  }
  const result = await sdk.fetchBuyState(mint, user)
  buyStateCache.set(key, { value: result, expiresAtMs: t + ttlMs })
  return { ...result, cacheHit: false }
}

async function fetchSellStateCached(sdk: PumpSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `${mint.toBase58()}|${user.toBase58()}`
  const t = nowMs()
  const cached = sellStateCache.get(key)
  if (cached && t < cached.expiresAtMs) {
    return { ...cached.value, cacheHit: true }
  }
  const result = await sdk.fetchSellState(mint, user)
  sellStateCache.set(key, { value: result, expiresAtMs: t + ttlMs })
  return { ...result, cacheHit: false }
}

async function fetchAmmSwapStateCached(ammSdk: PumpAmmSdk, mint: PublicKey, user: PublicKey, ttlMs: number) {
  const key = `amm|${mint.toBase58()}|${user.toBase58()}`
  const t = nowMs()
  const cached = ammSwapStateCache.get(key)
  if (cached && t < cached.expiresAtMs) {
    return { swapState: cached.value, cacheHit: true }
  }
  const [pool] = canonicalPumpPoolPda(mint)
  const swapState = await ammSdk.swapSolanaState(pool, user)
  ammSwapStateCache.set(key, { value: swapState, expiresAtMs: t + ttlMs })
  return { swapState, cacheHit: false }
}

async function buildTransactionOnly(
  connection: Connection,
  payer: Keypair,
  instructions: any[],
  extraSigners: Keypair[] = [],
  recentBlockhash?: string,
) {
  const blockhash = recentBlockhash || (await connection.getLatestBlockhash("processed")).blockhash
  const tx = new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash })
  for (const ix of instructions) tx.add(ix)
  if (extraSigners.length) tx.partialSign(...extraSigners)
  tx.sign(payer)
  return tx
}

async function fetchBlockhashCached(connection: Connection, ttlMs: number) {
  const t = nowMs()
  if (blockhashCache && t < blockhashCache.expiresAtMs) {
    return { blockhash: blockhashCache.value, cacheHit: true }
  }
  const { blockhash } = await connection.getLatestBlockhash("processed")
  blockhashCache = { value: blockhash, expiresAtMs: t + ttlMs }
  return { blockhash, cacheHit: false }
}

async function main() {
  const argv = process.argv.slice(2)
  const cmd = argv[0]
  if (!cmd) {
    console.log("Usage:")
    console.log("  create <NAME> <SYMBOL> <URI> [--send]")
    console.log("  create-buy <NAME> <SYMBOL> <URI> <SOL> [--slippage=1] [--send]")
    console.log("  buy <MINT> <SOL> [--slippage=1] [--send]")
    console.log("  sell <MINT> <AMOUNT_RAW> [--slippage=1] [--send]")
    console.log("  loop-buy <MINT> <SOL> [--repeat=3] [--interval-ms=100] [--cache-ttl-ms=1000] [--slippage=1] [--send]")
    console.log("  loop-sell <MINT> <AMOUNT_RAW> [--repeat=3] [--interval-ms=100] [--cache-ttl-ms=1000] [--slippage=1] [--send]")
    console.log("  collect-fees [--send]")
    console.log("  creator-balance")
    process.exit(1)
  }

  const heliusApiKey = requireEnv("HELIUS_API_KEY")
  const rpcUrl = `https://rpc.helius.xyz/?api-key=${heliusApiKey}`
  const secret = requireEnv("WALLET_SECRET")
  const wallet = Keypair.fromSecretKey(bs58.decode(secret))
  const httpAgent = new HttpsAgent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 5000 })
  const connection = new Connection(rpcUrl, { commitment: "processed", httpAgent })
  const sdk = new PumpSdk(connection)
  const ammSdk = new PumpAmmSdk(connection)

  const send = !!parseFlag(argv, "send")
  const slippageStr = parseFlag(argv, "slippage", "1") || "1"
  const slippage = Number(slippageStr)
  if (!isFinite(slippage) || slippage < 0) throw new Error("Invalid --slippage value")
  const modeStr = (parseFlag(argv, "mode", "pump") || "pump").toLowerCase()
  const mode: "pump" | "amm" = modeStr === "amm" ? "amm" : "pump"
  const cacheTtlMsStr = parseFlag(argv, "cache-ttl-ms", String(CACHE_TTL_DEFAULT_MS)) || String(CACHE_TTL_DEFAULT_MS)
  const cacheTtlMs = Number(cacheTtlMsStr)
  if (!isFinite(cacheTtlMs) || cacheTtlMs < 0) throw new Error("Invalid --cache-ttl-ms value")
  const blockhashTtlMsStr = parseFlag(argv, "blockhash-ttl-ms", "1000") || "1000"
  const blockhashTtlMs = Number(blockhashTtlMsStr)
  if (!isFinite(blockhashTtlMs) || blockhashTtlMs < 0) throw new Error("Invalid --blockhash-ttl-ms value")

  if (cmd === "create") {
    const name = argv[1]
    const symbol = argv[2]
    const uri = argv[3]
    if (!name || !symbol || !uri) throw new Error("create requires <NAME> <SYMBOL> <URI>")

    // Create requires a new mint signer
    const mint = Keypair.generate()
    const ixs = [
      await sdk.createInstruction({
        mint: mint.publicKey,
        name,
        symbol,
        uri,
        creator: wallet.publicKey,
        user: wallet.publicKey,
      }),
    ]
    console.log("mint:", mint.publicKey.toBase58())
    const { blockhash } = await fetchBlockhashCached(connection, blockhashTtlMs)
    await buildAndHandle(connection, wallet, ixs, [mint], send, blockhash)
    return
  }

  if (cmd === "create-buy") {
    const name = argv[1]
    const symbol = argv[2]
    const uri = argv[3]
    const solStr = argv[4]
    if (!name || !symbol || !uri || !solStr) throw new Error("create-buy requires <NAME> <SYMBOL> <URI> <SOL>")
    const solAmount = toLamports(solStr)
    const global = await sdk.fetchGlobal()
    const mint = Keypair.generate()

    const amount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig: null,
      mintSupply: null,
      bondingCurve: null,
      amount: solAmount,
    })
    const ixs = await sdk.createAndBuyInstructions({
      global,
      mint: mint.publicKey,
      name,
      symbol,
      uri,
      creator: wallet.publicKey,
      user: wallet.publicKey,
      solAmount,
      amount,
    })
    console.log("mint:", mint.publicKey.toBase58())
    const { blockhash } = await fetchBlockhashCached(connection, blockhashTtlMs)
    await buildAndHandle(connection, wallet, ixs, [mint], send, blockhash)
    return
  }

  if (cmd === "buy") {
    const mintStr = argv[1]
    const solStr = argv[2]
    if (!mintStr || !solStr) throw new Error("buy requires <MINT> <SOL>")
    const mint = new PublicKey(mintStr)
    const t0 = process.hrtime.bigint()
    const blockhashPromise = fetchBlockhashCached(connection, blockhashTtlMs)
    let tGlobalStart = process.hrtime.bigint()
    let tGlobalEnd = tGlobalStart
    let tStateStart = process.hrtime.bigint()
    let tStateEnd = tStateStart
    let global: any = null
    let globalHit = false
    let stateHit = false
    let bondingCurveAccountInfo: any
    let bondingCurve: any
    let associatedUserAccountInfo: any
    let ammSwap: any

    if (mode === "pump") {
      tGlobalStart = process.hrtime.bigint()
      const globalPromise = fetchGlobalCached(sdk, cacheTtlMs)
      tStateStart = process.hrtime.bigint()
      const statePromise = fetchBuyStateCached(sdk, mint, wallet.publicKey, cacheTtlMs)
      const [g, s] = await Promise.all([globalPromise, statePromise])
      global = g.global; globalHit = g.cacheHit
      bondingCurveAccountInfo = s.bondingCurveAccountInfo; bondingCurve = s.bondingCurve; associatedUserAccountInfo = s.associatedUserAccountInfo; stateHit = s.cacheHit
      tGlobalEnd = process.hrtime.bigint()
      tStateEnd = process.hrtime.bigint()
    } else {
      tStateStart = process.hrtime.bigint()
      const { swapState, cacheHit } = await fetchAmmSwapStateCached(ammSdk, mint, wallet.publicKey, cacheTtlMs)
      ammSwap = swapState
      stateHit = cacheHit
      tStateEnd = process.hrtime.bigint()
    }
    const solAmount = toLamports(solStr)
    let tAmtStart = process.hrtime.bigint()
    let tIxsStart = process.hrtime.bigint()
    let tAmtMsOverride: number | null = null
    let ixs: any[] = []
    if (mode === "amm") {
      tAmtStart = process.hrtime.bigint(); tIxsStart = tAmtStart
      ixs = await ammSdk.buyQuoteInput(ammSwap, solAmount, slippage)
    } else {
      tAmtStart = process.hrtime.bigint()
      const amount = getBuyTokenAmountFromSolAmount({
        global,
        feeConfig: null,
        mintSupply: bondingCurve.tokenTotalSupply,
        bondingCurve,
        amount: solAmount,
      })
      tIxsStart = process.hrtime.bigint()
      ixs = await sdk.buyInstructions({
        global,
        bondingCurveAccountInfo,
        bondingCurve,
        associatedUserAccountInfo,
        mint,
        user: wallet.publicKey,
        solAmount,
        amount,
        slippage,
      })
    }
    const tIxsEnd = process.hrtime.bigint()
    const tTxStart = process.hrtime.bigint()
    const { blockhash } = await blockhashPromise
    const tx = await buildTransactionOnly(connection, wallet, ixs, [], blockhash)
    const tTxEnd = process.hrtime.bigint()
    const tSimStart = process.hrtime.bigint()
    const sim = await connection.simulateTransaction(tx)
    const tSimEnd = process.hrtime.bigint()

    const tTotalMs = nsDiffMs(t0, tTxEnd)
    const tGlobalMs = nsDiffMs(tGlobalStart, tGlobalEnd)
    const tStateMs = nsDiffMs(tStateStart, tStateEnd)
    const tAmtMs = tAmtMsOverride ?? nsDiffMs(tAmtStart, tIxsStart)
    const tIxsMs = nsDiffMs(tIxsStart, tIxsEnd)
    const tTxMs = nsDiffMs(tTxStart, tTxEnd)
    const tSimMs = nsDiffMs(tSimStart, tSimEnd)

    const simulateStatus = sim.value.err ? "ERROR" : "OK"
    const cacheStr = mode === "amm" ? `amm=${stateHit?"hit":"miss"}` : `global=${globalHit?"hit":"miss"} | state=${stateHit?"hit":"miss"}`
    console.log([
      "",
      "[BUY timing]",
      `Mint: ${mintStr}`,
      `Amount: ${solStr} SOL   Slippage: ${slippage}`,
      `Cache: ${cacheStr}`,
      `- Global fetch: ${ms(tGlobalMs)}`,
      `- State fetch: ${ms(tStateMs)}`,
      `- Amount calc: ${ms(tAmtMs)}`,
      `- Build ixs:   ${ms(tIxsMs)}`,
      `- Build tx:    ${ms(tTxMs)}`,
      `- Simulate:    ${ms(tSimMs)} (${simulateStatus})`,
      `Ready to send in: ${ms(tTotalMs)}`,
    ].join("\n"))

    if (send) {
      if (sim.value.err) throw new Error("Simulation failed; refusing to send")
      const sig = await sendAndConfirmTransaction(connection, tx, [wallet])
      console.log("signature:", sig)
    }
    return
  }

  if (cmd === "sell") {
    const mintStr = argv[1]
    const amountRawStr = argv[2]
    if (!mintStr || !amountRawStr) throw new Error("sell requires <MINT> <AMOUNT_RAW>")
    const mint = new PublicKey(mintStr)
    const amount = new BN(amountRawStr)
    if (amount.lte(new BN(0))) throw new Error("AMOUNT_RAW must be > 0")

    const t0 = process.hrtime.bigint()
    const blockhashPromise = fetchBlockhashCached(connection, blockhashTtlMs)
    const tGlobalStart = process.hrtime.bigint()
    const globalPromise = fetchGlobalCached(sdk, cacheTtlMs)
    const tStateStart = process.hrtime.bigint()
    const statePromise = fetchSellStateCached(sdk, mint, wallet.publicKey, cacheTtlMs)
    const [{ global, cacheHit: globalHit }, { bondingCurveAccountInfo, bondingCurve, cacheHit: stateHit }] = await Promise.all([globalPromise, statePromise])
    const tGlobalEnd = process.hrtime.bigint()
    const tStateEnd = process.hrtime.bigint()
    const solAmount = getSellSolAmountFromTokenAmount({
      global,
      feeConfig: null,
      mintSupply: bondingCurve.tokenTotalSupply,
      bondingCurve,
      amount,
    })
    let tIxsStart = process.hrtime.bigint()
    let tAmtMsOverride: number | null = null
    let ixs: any[] = []
    const isAmm = !!bondingCurve.complete
    if (isAmm) {
      const tAmmStart = process.hrtime.bigint()
      const { swapState } = await fetchAmmSwapStateCached(ammSdk, mint, wallet.publicKey, cacheTtlMs)
      const tAmmEnd = process.hrtime.bigint()
      tAmtMsOverride = nsDiffMs(tAmmStart, tAmmEnd)
      tIxsStart = process.hrtime.bigint()
      ixs = await ammSdk.sellBaseInput(swapState, amount, slippage)
    } else {
      tIxsStart = process.hrtime.bigint()
      ixs = await sdk.sellInstructions({
        global,
        bondingCurveAccountInfo,
        bondingCurve,
        mint,
        user: wallet.publicKey,
        amount,
        solAmount,
        slippage,
      })
    }
    const tIxsEnd = process.hrtime.bigint()
    const tTxStart = process.hrtime.bigint()
    const { blockhash } = await blockhashPromise
    const tx = await buildTransactionOnly(connection, wallet, ixs, [], blockhash)
    const tTxEnd = process.hrtime.bigint()
    const tSimStart = process.hrtime.bigint()
    const sim = await connection.simulateTransaction(tx)
    const tSimEnd = process.hrtime.bigint()

    const tTotalMs = nsDiffMs(t0, tTxEnd)
    const tGlobalMs = nsDiffMs(tGlobalStart, tGlobalEnd)
    const tStateMs = nsDiffMs(tStateStart, tStateEnd)
    const tIxsMs = nsDiffMs(tIxsStart, tIxsEnd)
    const tTxMs = nsDiffMs(tTxStart, tTxEnd)
    const tSimMs = nsDiffMs(tSimStart, tSimEnd)

    const simulateStatus = sim.value.err ? "ERROR" : "OK"
    const cacheStr = `global=${globalHit?"hit":"miss"} | state=${stateHit?"hit":"miss"}`
    console.log([
      "",
      "[SELL timing]",
      `Mint: ${mintStr}`,
      `Amount in (raw): ${amountRawStr}   Slippage: ${slippage}`,
      `Cache: ${cacheStr}`,
      `- Global fetch: ${ms(tGlobalMs)}`,
      `- State fetch: ${ms(tStateMs)}`,
      `- Build ixs:   ${ms(tIxsMs)}`,
      `- Build tx:    ${ms(tTxMs)}`,
      `- Simulate:    ${ms(tSimMs)} (${simulateStatus})`,
      `Ready to send in: ${ms(tTotalMs)}`,
    ].join("\n"))

    if (send) {
      if (sim.value.err) throw new Error("Simulation failed; refusing to send")
      const sig = await sendAndConfirmTransaction(connection, tx, [wallet])
      console.log("signature:", sig)
    }
    return
  }

  // --- Loop commands to keep process alive and reuse cache ---
  function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)) }

  if (cmd === "loop-buy") {
    const mintStr = argv[1]
    const solStr = argv[2]
    if (!mintStr || !solStr) throw new Error("loop-buy requires <MINT> <SOL>")
    const mint = new PublicKey(mintStr)
    const repeatStr = parseFlag(argv, "repeat", "3") || "3"
    const intervalStr = parseFlag(argv, "interval-ms", "100") || "100"
    const repeat = Math.max(1, Math.floor(Number(repeatStr)))
    const intervalMs = Math.max(0, Math.floor(Number(intervalStr)))
    const baseSolAmount = toLamports(solStr)
    
    // Function to generate randomized SOL amount within ±0.01 SOL range
    function getRandomizedSolAmount(): BN {
      const baseSol = Number(solStr)
      const minSol = Math.max(0.001, baseSol - 0.01) // Ensure minimum 0.001 SOL
      const maxSol = baseSol + 0.01
      const randomSol = Math.random() * (maxSol - minSol) + minSol
      return toLamports(randomSol.toString())
    }

    let sumReady = 0, sumGlobal = 0, sumState = 0, sumBlockhash = 0, sumAmount = 0, sumIxs = 0, sumTx = 0, sumSim = 0
    let hitsGlobal = 0, hitsState = 0, hitsBlockhash = 0

    for (let i = 0; i < repeat; i++) {
      const t0 = process.hrtime.bigint()
      let tGlobalStart = process.hrtime.bigint()
      let tGlobalEnd = tGlobalStart
      let tStateStart = process.hrtime.bigint()
      let tStateEnd = tStateStart
      const tBlockhashStart = process.hrtime.bigint()
      const blockhashPromise = fetchBlockhashCached(connection, blockhashTtlMs)
      let global: any = null
      let globalHit = false
      let stateHit = false
      let bondingCurveAccountInfo: any
      let bondingCurve: any
      let associatedUserAccountInfo: any
      let ammSwap: any
      if (mode === "pump") {
        tGlobalStart = process.hrtime.bigint()
        const globalPromise = fetchGlobalCached(sdk, cacheTtlMs)
        tStateStart = process.hrtime.bigint()
        const statePromise = fetchBuyStateCached(sdk, mint, wallet.publicKey, cacheTtlMs)
        const [g, s] = await Promise.all([globalPromise, statePromise])
        global = g.global; globalHit = g.cacheHit
        bondingCurveAccountInfo = s.bondingCurveAccountInfo; bondingCurve = s.bondingCurve; associatedUserAccountInfo = s.associatedUserAccountInfo; stateHit = s.cacheHit
        tGlobalEnd = process.hrtime.bigint()
        tStateEnd = process.hrtime.bigint()
      } else {
        tStateStart = process.hrtime.bigint()
        const { swapState, cacheHit } = await fetchAmmSwapStateCached(ammSdk, mint, wallet.publicKey, cacheTtlMs)
        ammSwap = swapState
        stateHit = cacheHit
        tStateEnd = process.hrtime.bigint()
      }
      const tBlockhashEnd = process.hrtime.bigint()
      const solAmount = getRandomizedSolAmount()
      let tAmtStart = process.hrtime.bigint()
      let tIxsStart = process.hrtime.bigint()
      let tAmtMsOverride: number | null = null
      let ixs: any[] = []
      if (mode === "amm") {
        tAmtStart = process.hrtime.bigint(); tIxsStart = tAmtStart
        ixs = await ammSdk.buyQuoteInput(ammSwap, solAmount, slippage)
      } else {
        tAmtStart = process.hrtime.bigint()
        const amount = getBuyTokenAmountFromSolAmount({
          global,
          feeConfig: null,
          mintSupply: bondingCurve.tokenTotalSupply,
          bondingCurve,
          amount: solAmount,
        })
        tIxsStart = process.hrtime.bigint()
        ixs = await sdk.buyInstructions({
          global,
          bondingCurveAccountInfo,
          bondingCurve,
          associatedUserAccountInfo,
          mint,
          user: wallet.publicKey,
          solAmount,
          amount,
          slippage,
        })
      }
      const tIxsEnd = process.hrtime.bigint()
      const tTxStart = process.hrtime.bigint()
      const { blockhash, cacheHit: blockhashHit } = await blockhashPromise
      const tx = await buildTransactionOnly(connection, wallet, ixs, [], blockhash)
      const tTxEnd = process.hrtime.bigint()
      const tSimStart = process.hrtime.bigint()
      const sim = await connection.simulateTransaction(tx)
      const tSimEnd = process.hrtime.bigint()

      const readyMs = nsDiffMs(t0, tTxEnd)
      const globalMs = nsDiffMs(tGlobalStart, tGlobalEnd)
      const stateMs = nsDiffMs(tStateStart, tStateEnd)
      const blockhashMs = nsDiffMs(tBlockhashStart, tBlockhashEnd)
      const amountMs = tAmtMsOverride ?? nsDiffMs(tAmtStart, tIxsStart)
      const ixsMs = nsDiffMs(tIxsStart, tIxsEnd)
      const txMs = nsDiffMs(tTxStart, tTxEnd)
      const simMs = nsDiffMs(tSimStart, tSimEnd)

      sumReady += readyMs; sumGlobal += globalMs; sumState += stateMs; sumBlockhash += blockhashMs; sumAmount += amountMs; sumIxs += ixsMs; sumTx += txMs; sumSim += simMs
      if (globalHit) hitsGlobal++
      if (stateHit) hitsState++
      if (blockhashHit) hitsBlockhash++

      const simulateStatus = sim.value.err ? "ERROR" : "OK"
      const cacheStr = mode === "amm"
        ? `amm=${stateHit?"hit":"miss"} | blockhash=${blockhashHit?"hit":"miss"}`
        : `global=${globalHit?"hit":"miss"} | state=${stateHit?"hit":"miss"} | blockhash=${blockhashHit?"hit":"miss"}`
      const actualSolAmount = (solAmount.toNumber() / 1_000_000_000).toFixed(4)
      console.log([
        `\n[loop-buy #${i + 1}]`,
        `Amount: ${actualSolAmount} SOL (randomized from ${solStr} ±0.01)`,
        `Cache: ${cacheStr}`,
        `- Global fetch: ${ms(globalMs)}`,
        `- State fetch: ${ms(stateMs)}`,
        `- Blockhash:   ${ms(blockhashMs)}`,
        `- Amount calc: ${ms(amountMs)}`,
        `- Build ixs:   ${ms(ixsMs)}`,
        `- Build tx:    ${ms(txMs)}`,
        `- Simulate:    ${ms(simMs)} (${simulateStatus})`,
        `Ready to send in: ${ms(readyMs)}`,
      ].join("\n"))

      if (send) {
        if (sim.value.err) throw new Error("Simulation failed; refusing to send")
        const sig = await sendAndConfirmTransaction(connection, tx, [wallet])
        console.log("signature:", sig)
      }

      if (i < repeat - 1 && intervalMs > 0) await sleep(intervalMs)
    }

    const cnt = repeat
    console.log([
      "",
      "[loop-buy averages]",
      `- Global fetch: ${ms(sumGlobal/cnt)}`,
      `- State fetch: ${ms(sumState/cnt)}`,
      `- Blockhash:   ${ms(sumBlockhash/cnt)}`,
      `- Amount calc: ${ms(sumAmount/cnt)}`,
      `- Build ixs:   ${ms(sumIxs/cnt)}`,
      `- Build tx:    ${ms(sumTx/cnt)}`,
      `- Simulate:    ${ms(sumSim/cnt)}`,
      `Ready to send avg: ${ms(sumReady/cnt)}`,
      `Cache hits: global=${hitsGlobal}/${cnt}, state=${hitsState}/${cnt}, blockhash=${hitsBlockhash}/${cnt}`,
    ].join("\n"))
    return
  }

  if (cmd === "loop-sell") {
    const mintStr = argv[1]
    const amountRawStr = argv[2]
    if (!mintStr || !amountRawStr) throw new Error("loop-sell requires <MINT> <AMOUNT_RAW>")
    const mint = new PublicKey(mintStr)
    const amountIn = new BN(amountRawStr)
    if (amountIn.lte(new BN(0))) throw new Error("AMOUNT_RAW must be > 0")
    const repeatStr = parseFlag(argv, "repeat", "3") || "3"
    const intervalStr = parseFlag(argv, "interval-ms", "100") || "100"
    const repeat = Math.max(1, Math.floor(Number(repeatStr)))
    const intervalMs = Math.max(0, Math.floor(Number(intervalStr)))

    let sumReady = 0, sumGlobal = 0, sumState = 0, sumIxs = 0, sumTx = 0, sumSim = 0
    let hitsGlobal = 0, hitsState = 0

    for (let i = 0; i < repeat; i++) {
      const t0 = process.hrtime.bigint()
      const blockhashPromise = fetchBlockhashCached(connection, blockhashTtlMs)
      const tGlobalStart = process.hrtime.bigint()
      const globalPromise = fetchGlobalCached(sdk, cacheTtlMs)
      const tStateStart = process.hrtime.bigint()
      const statePromise = fetchSellStateCached(sdk, mint, wallet.publicKey, cacheTtlMs)
      const [{ global, cacheHit: globalHit }, { bondingCurveAccountInfo, bondingCurve, cacheHit: stateHit }] = await Promise.all([globalPromise, statePromise])
      const tGlobalEnd = process.hrtime.bigint()
      const tStateEnd = process.hrtime.bigint()
      const tIxsStart = process.hrtime.bigint()
      const solAmount = getSellSolAmountFromTokenAmount({
        global,
        feeConfig: null,
        mintSupply: bondingCurve.tokenTotalSupply,
        bondingCurve,
        amount: amountIn,
      })
      const ixs = await sdk.sellInstructions({
        global,
        bondingCurveAccountInfo,
        bondingCurve,
        mint,
        user: wallet.publicKey,
        amount: amountIn,
        solAmount,
        slippage,
      })
      const tIxsEnd = process.hrtime.bigint()
      const tTxStart = process.hrtime.bigint()
      const { blockhash } = await blockhashPromise
      const tx = await buildTransactionOnly(connection, wallet, ixs, [], blockhash)
      const tTxEnd = process.hrtime.bigint()
      const tSimStart = process.hrtime.bigint()
      const sim = await connection.simulateTransaction(tx)
      const tSimEnd = process.hrtime.bigint()

      const readyMs = nsDiffMs(t0, tTxEnd)
      const globalMs = nsDiffMs(tGlobalStart, tGlobalEnd)
      const stateMs = nsDiffMs(tStateStart, tStateEnd)
      const ixsMs = nsDiffMs(tIxsStart, tIxsEnd)
      const txMs = nsDiffMs(tTxStart, tTxEnd)
      const simMs = nsDiffMs(tSimStart, tSimEnd)

      sumReady += readyMs; sumGlobal += globalMs; sumState += stateMs; sumIxs += ixsMs; sumTx += txMs; sumSim += simMs
      if (globalHit) hitsGlobal++
      if (stateHit) hitsState++

      const simulateStatus = sim.value.err ? "ERROR" : "OK"
      const cacheStr = `global=${globalHit?"hit":"miss"} | state=${stateHit?"hit":"miss"}`
      console.log([
        `\n[loop-sell #${i + 1}]`,
        `Cache: ${cacheStr}`,
        `- Global fetch: ${ms(globalMs)}`,
        `- State fetch: ${ms(stateMs)}`,
        `- Build ixs:   ${ms(ixsMs)}`,
        `- Build tx:    ${ms(txMs)}`,
        `- Simulate:    ${ms(simMs)} (${simulateStatus})`,
        `Ready to send in: ${ms(readyMs)}`,
      ].join("\n"))

      if (send) {
        if (sim.value.err) throw new Error("Simulation failed; refusing to send")
        const sig = await sendAndConfirmTransaction(connection, tx, [wallet])
        console.log("signature:", sig)
      }

      if (i < repeat - 1 && intervalMs > 0) await sleep(intervalMs)
    }

    const cnt = repeat
    console.log([
      "",
      "[loop-sell averages]",
      `- Global fetch: ${ms(sumGlobal/cnt)}`,
      `- State fetch: ${ms(sumState/cnt)}`,
      `- Build ixs:   ${ms(sumIxs/cnt)}`,
      `- Build tx:    ${ms(sumTx/cnt)}`,
      `- Simulate:    ${ms(sumSim/cnt)}`,
      `Ready to send avg: ${ms(sumReady/cnt)}`,
      `Cache hits: global=${hitsGlobal}/${cnt}, state=${hitsState}/${cnt}`,
    ].join("\n"))
    return
  }

  if (cmd === "collect-fees") {
    const ixs = await sdk.collectCoinCreatorFeeInstructions(wallet.publicKey)
    await buildAndHandle(connection, wallet, ixs, [], send)
    return
  }

  if (cmd === "creator-balance") {
    const lamports = await sdk.getCreatorVaultBalanceBothPrograms(wallet.publicKey)
    console.log(lamports.toString())
    return
  }

  throw new Error("Unknown command")
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

