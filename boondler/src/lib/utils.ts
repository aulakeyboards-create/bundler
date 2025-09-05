import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatNumberCompact(value: number): string {
  try {
    const f = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 })
    return f.format(value)
  } catch {
    return String(value)
  }
}

// Safe PublicKey parse helper to guard user input
export function safePublicKey(input: string): import("@solana/web3.js").PublicKey | null {
  try {
    const { PublicKey } = require("@solana/web3.js")
    return new PublicKey(input)
  } catch {
    return null
  }
}

export function formatLamports(lamports: number | bigint): string {
  const v = typeof lamports === "bigint" ? Number(lamports) : lamports
  if (!isFinite(v)) return "0"
  const LAMPORTS_PER_SOL = 1_000_000_000
  return (v / LAMPORTS_PER_SOL).toFixed(4)
}

export function formatTokens(amount: number, decimals: number = 6): string {
  if (!isFinite(amount)) return "0"
  const factor = Math.pow(10, decimals)
  return (amount / factor).toFixed(4)
}

export function formatUsd(value: number): string {
  if (!isFinite(value)) return "$0.00"
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value)
  } catch {
    return `$${value.toFixed(2)}`
  }
}
