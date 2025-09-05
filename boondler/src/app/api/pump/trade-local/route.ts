export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const body = await request.text()
    const upstream = await fetch("https://pumpportal.fun/api/trade-local", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      cache: "no-store",
    })
    const text = await upstream.text()
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
    })
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "trade-local proxy error" }, { status: 500 })
  }
}


