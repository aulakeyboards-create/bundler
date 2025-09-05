export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const { apiKey, encodedSignedTransactionsBs58, options } = await request.json()
    if (!apiKey) return Response.json({ error: "Missing Helius API key" }, { status: 400 })
    if (!Array.isArray(encodedSignedTransactionsBs58) || encodedSignedTransactionsBs58.length === 0) {
      return Response.json({ error: "encodedSignedTransactionsBs58 required" }, { status: 400 })
    }
    // Helius expects base64-encoded txs for simulateBundle
    // Our txs are base58; convert to base64 on the server for simplicity
    const bs58 = (await import("bs58")).default
    const b64arr = encodedSignedTransactionsBs58.map((b58: string) => {
      const bytes = bs58.decode(b58)
      // Node's Buffer to base64
      return Buffer.from(bytes).toString("base64")
    })

    const payload = {
      jsonrpc: "2.0",
      id: "1",
      method: "simulateBundle",
      params: [
        {
          encodedTransactions: b64arr,
          skipSigVerify: Boolean(options?.skipSigVerify ?? false),
          replaceRecentBlockhash: Boolean(options?.replaceRecentBlockhash ?? false),
        },
      ],
    }

    const upstream = await fetch(`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    })
    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
    })
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "simulate-bundle proxy error" }, { status: 500 })
  }
}


