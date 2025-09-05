import { ComputeBudgetProgram, Transaction } from "@solana/web3.js"
import { COMPUTE_UNITS_DEFAULT, MICRO_LAMPORTS_PER_LAMPORT } from "@/lib/constants"

export function addPriorityFee(tx: Transaction, tipLamports?: number): void {
  if (!tipLamports || tipLamports <= 0) return
  const computeUnits = COMPUTE_UNITS_DEFAULT
  const microLamportsTotal = Math.max(0, Math.floor(tipLamports * MICRO_LAMPORTS_PER_LAMPORT))
  const microLamportsPerCU = Math.max(1, Math.floor(microLamportsTotal / computeUnits))
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: microLamportsPerCU }))
}

export function addComputeBudgetMicrolamports(tx: Transaction, microLamports?: number): void {
  if (!microLamports || microLamports <= 0) return
  const computeUnits = COMPUTE_UNITS_DEFAULT
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }))
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: Math.floor(microLamports) }))
}


