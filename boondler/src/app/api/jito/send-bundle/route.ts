import bs58 from "bs58"
export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const { encodedSignedTransactions, encoding } = await request.json()
    if (!Array.isArray(encodedSignedTransactions) || encodedSignedTransactions.length === 0) {
      return Response.json({ error: "encodedSignedTransactions must be a non-empty array of base64 strings" }, { status: 400 })
    }

    const isProbablyBase58 = (value: string): boolean => /^[1-9A-HJ-NP-Za-km-z]+$/.test(value)
    const inputEncoding = typeof encoding === "string" ? encoding.toLowerCase() : undefined
    const base64Transactions = encodedSignedTransactions.map((t: string) => {
      if (inputEncoding === "base64") return t
      if (inputEncoding === "base58") return Buffer.from(bs58.decode(t)).toString("base64")
      return isProbablyBase58(t) ? Buffer.from(bs58.decode(t)).toString("base64") : t
    })

    const payload = {
      jsonrpc: "2.0",
      id: 1,
      method: "sendBundle",
      // Jito expects an encoding hint when sending base64 transactions
      // Docs example: params: [[...base64Txs], { encoding: "base64" }]
      params: [base64Transactions, { encoding: "base64" }],
    }

    const url = process.env.JITO_BUNDLE_URL || "https://mainnet.block-engine.jito.wtf/api/v1/bundles"
    const xJitoAuth = request.headers.get("x-jito-auth") || process.env.JITO_AUTH || undefined

    const makeRequest = async () =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(xJitoAuth ? { "x-jito-auth": xJitoAuth } : {}),
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      })

    // Respect Jito's documented 1 req/sec rate limit for txn endpoints
    // Implement exponential backoff with jitter and honor Retry-After if provided
    let upstream = await makeRequest()
    if (upstream.status === 429 || upstream.status === 503) {
      const maxAttempts = 5
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const retryAfterHeader = upstream.headers.get("retry-after")
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN
        const baseDelayMs = isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.max(1000, Math.floor(retryAfterSec * 1000))
          : Math.floor(1100 * Math.pow(2, attempt)) // ~1.1s, 2.2s, 4.4s, ...
        const jitterMs = Math.floor(Math.random() * 250)
        await new Promise((r) => setTimeout(r, baseDelayMs + jitterMs))
        upstream = await makeRequest()
        if (upstream.status !== 429 && upstream.status !== 503) break
      }
    }

    const text = await upstream.text()
    const headers = new Headers()
    headers.set("Content-Type", upstream.headers.get("content-type") || "application/json")
    const bundleId = upstream.headers.get("x-bundle-id")
    if (bundleId) headers.set("x-bundle-id", bundleId)

    return new Response(text, { status: upstream.status, headers })
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "Jito proxy error" }, { status: 500 })
  }
}


