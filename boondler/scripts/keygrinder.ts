#!/usr/bin/env tsx

import { Keypair } from "@solana/web3.js"
import bs58 from "bs58"

interface GrindOptions {
  prefix?: string
  suffix?: string
  maxAttempts?: number
}

function parseArgs(): GrindOptions {
  const args = process.argv.slice(2)
  const options: GrindOptions = {
    maxAttempts: 100000000 // 100 million max by default
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--starts-with' && i + 1 < args.length) {
      options.prefix = args[i + 1]
      i++
    } else if (arg === '--ends-with' && i + 1 < args.length) {
      options.suffix = args[i + 1]
      i++
    } else if (arg === '--max-attempts' && i + 1 < args.length) {
      options.maxAttempts = parseInt(args[i + 1])
      i++
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
🔑 Solana Vanity Address Grinder

Usage: npm run keygrind -- [options]

Options:
  --starts-with <string>   Address must start with this (case-sensitive)
  --ends-with <string>     Address must end with this (case-sensitive)  
  --max-attempts <number>  Maximum attempts (default: 100,000,000)
  --help, -h               Show this help

Examples:
  npm run keygrind -- --starts-with munch --ends-with pump
  npm run keygrind -- --starts-with sol
  npm run keygrind -- --ends-with dev --max-attempts 1000000
`)
      process.exit(0)
    }
  }

  return options
}

function estimateDifficulty(prefix?: string, suffix?: string): number {
  const base58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
  let difficulty = 1
  
  if (prefix) {
    difficulty *= Math.pow(base58Alphabet.length, prefix.length)
  }
  if (suffix) {
    difficulty *= Math.pow(base58Alphabet.length, suffix.length)
  }
  
  return Math.floor(difficulty)
}

function formatNumber(num: number): string {
  return num.toLocaleString()
}

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`
  } else {
    return `${seconds}.${Math.floor((ms % 1000) / 100)}s`
  }
}

async function grindVanityAddress(options: GrindOptions): Promise<void> {
  const { prefix, suffix, maxAttempts = 100000000 } = options

  if (!prefix && !suffix) {
    console.error("❌ Error: Must specify --starts-with or --ends-with (or both)")
    process.exit(1)
  }

  console.log("🔥 Starting Solana vanity address grinder...")
  console.log("")
  
  if (prefix) console.log(`🎯 Must start with: "${prefix}"`)
  if (suffix) console.log(`🎯 Must end with: "${suffix}"`)
  console.log(`🔢 Max attempts: ${formatNumber(maxAttempts)}`)
  
  const difficulty = estimateDifficulty(prefix, suffix)
  console.log(`📊 Estimated difficulty: ~${formatNumber(difficulty)} attempts`)
  console.log("")
  console.log("⚡ Grinding keys... (Press Ctrl+C to stop)")
  console.log("")

  let attempts = 0
  const startTime = Date.now()
  let lastLogTime = startTime

  while (attempts < maxAttempts) {
    // Generate a new keypair
    const keypair = Keypair.generate()
    const address = keypair.publicKey.toBase58()
    
    // Check if it matches our criteria
    const matchesPrefix = prefix ? address.startsWith(prefix) : true
    const matchesSuffix = suffix ? address.endsWith(suffix) : true
    
    if (matchesPrefix && matchesSuffix) {
      const elapsed = Date.now() - startTime
      const secretKey = bs58.encode(keypair.secretKey)
      
      console.log("🎉 SUCCESS! Found your vanity address!")
      console.log("")
      console.log(`📍 Public Key:  ${address}`)
      console.log(`🔐 Private Key: ${secretKey}`)
      console.log("")
      console.log(`⏱️  Time: ${formatTime(elapsed)}`)
      console.log(`🔢 Attempts: ${formatNumber(attempts + 1)}`)
      console.log(`⚡ Rate: ${formatNumber(Math.floor((attempts + 1) * 1000 / elapsed))} keys/sec`)
      console.log("")
      console.log("⚠️  SAVE YOUR PRIVATE KEY SECURELY!")
      console.log("   Anyone with this key controls the wallet.")
      console.log("")
      
      return
    }
    
    attempts++
    
    // Log progress every 50,000 attempts
    if (attempts % 50000 === 0) {
      const now = Date.now()
      const elapsed = now - startTime
      const rate = Math.floor(attempts * 1000 / elapsed)
      const intervalRate = Math.floor(50000 * 1000 / (now - lastLogTime))
      
      console.log(`⏳ ${formatNumber(attempts)} attempts | ${formatTime(elapsed)} | ${formatNumber(rate)} keys/sec | recent: ${formatNumber(intervalRate)} keys/sec`)
      lastLogTime = now
    }
  }
  
  // If we get here, we didn't find a match
  const elapsed = Date.now() - startTime
  console.log("")
  console.log("❌ Reached maximum attempts without finding a match")
  console.log(`⏱️  Total time: ${formatTime(elapsed)}`)
  console.log(`🔢 Total attempts: ${formatNumber(attempts)}`)
  console.log(`⚡ Average rate: ${formatNumber(Math.floor(attempts * 1000 / elapsed))} keys/sec`)
  console.log("")
  console.log("💡 Try increasing --max-attempts or using shorter prefix/suffix")
}

async function main() {
  try {
    const options = parseArgs()
    await grindVanityAddress(options)
  } catch (error) {
    console.error("❌ Error:", error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

// Handle Ctrl+C gracefully
process.on('SIGINT', () => {
  console.log("\n\n⏹️  Grinder stopped by user")
  console.log("👋 Thanks for using the keygrinder!")
  process.exit(0)
})

if (require.main === module) {
  main()
}
