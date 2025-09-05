export type CurveParams = {
  // Virtual reserves at start (SOL and token units, not lamports/raw)
  virtualSolReserves: number
  virtualTokenReserves: number
  // Fees: curve trading fee and any extra fee applied before funds hit the curve
  curveFee: number // e.g., 0.01 for 1%
  extraFee: number // e.g., 0.005 for 0.5% (Pump Portal Local)
  // Supply references for percentage calculations
  curveSupply: number // e.g., 800_000_000
  totalSupply: number // e.g., 1_000_000_000
}

export const DEFAULT_CURVE_PARAMS: CurveParams = {
  virtualSolReserves: 30, // SOL
  virtualTokenReserves: 1_073_000_191, // tokens
  curveFee: 0.01,
  extraFee: 0.005, // Portal Local additional fee
  curveSupply: 800_000_000,
  totalSupply: 1_000_000_000,
}

export type Allocation = {
  solIn: number
  netSolIn: number
  tokensOut: number
  priceBefore: number // SOL per token
  priceAfter: number // SOL per token
  pctOfCurve: number
  pctOfTotal: number
}

export type Simulation = {
  params: CurveParams
  allocations: Allocation[]
  totals: {
    solIn: number
    netSolIn: number
    tokensOut: number
    pctOfCurve: number
    pctOfTotal: number
    priceEnd: number
  }
}

function clampNonNeg(v: number): number { return isFinite(v) && v > 0 ? v : 0 }

export function simulateSequentialBuysSOL(buysSOL: number[], params?: Partial<CurveParams>): Simulation {
  const p: CurveParams = { ...DEFAULT_CURVE_PARAMS, ...(params || {}) }
  let vs = Math.max(0, p.virtualSolReserves)
  let vt = Math.max(1e-9, p.virtualTokenReserves)
  const curveFee = clampNonNeg(p.curveFee)
  const extraFee = clampNonNeg(p.extraFee)

  const allocations: Allocation[] = []
  let totalSol = 0
  let totalNet = 0
  let totalTokens = 0

  for (const s of buysSOL) {
    const solIn = clampNonNeg(s)
    const priceBefore = vs / vt
    const net = solIn * (1 - curveFee) * (1 - extraFee)
    const tokensOut = (vt * net) / (vs + net)
    // Update pool
    vs += net
    vt -= tokensOut
    const priceAfter = vs / vt
    const pctCurve = p.curveSupply > 0 ? (tokensOut / p.curveSupply) * 100 : 0
    const pctTotal = p.totalSupply > 0 ? (tokensOut / p.totalSupply) * 100 : 0
    allocations.push({ solIn, netSolIn: net, tokensOut, priceBefore, priceAfter, pctOfCurve: pctCurve, pctOfTotal: pctTotal })
    totalSol += solIn
    totalNet += net
    totalTokens += tokensOut
  }

  const priceEnd = vs / vt
  const totals = {
    solIn: totalSol,
    netSolIn: totalNet,
    tokensOut: totalTokens,
    pctOfCurve: p.curveSupply > 0 ? (totalTokens / p.curveSupply) * 100 : 0,
    pctOfTotal: p.totalSupply > 0 ? (totalTokens / p.totalSupply) * 100 : 0,
    priceEnd,
  }

  return { params: p, allocations, totals }
}


