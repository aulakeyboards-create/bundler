export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const upstream = await fetch("https://pump.fun/api/ipfs", {
      method: "POST",
      body: formData,
      cache: "no-store",
    })
    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
    })
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "IPFS proxy error" }, { status: 500 })
  }
}


