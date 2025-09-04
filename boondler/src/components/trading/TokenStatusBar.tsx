"use client"

import * as React from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useAppContext } from "@/contexts/app-context"
import { WSOL_MINT } from "@/lib/constants"
import { searchJupTokens } from "@/lib/jup"
import { usePumpfunLive } from "@/hooks/use-pumpfun-live"
import { deriveCanonicalPumpPoolPda } from "@/lib/pumpfun"
import { PublicKey } from "@solana/web3.js"

export type TokenMeta = {
  mint: string
  symbol: string
  name: string
  imageUrl?: string
  marketCapUsd?: number
}

export function TokenStatusBar({
  tokens,
  selectedMint,
  onSelectMint,
}: {
  tokens?: TokenMeta[]
  selectedMint: string | null
  onSelectMint: (mint: string) => void
}) {
  const { portfolio, wsBegin, wsEnd, wsConnected } = useAppContext()
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const WSOL_LOGO_URL = "/sol.png"

  const portfolioTokens: TokenMeta[] = React.useMemo(() => {
    const map: Record<string, TokenMeta> = {}
    Object.values(portfolio.tokensByAddress || {}).forEach((arr) => {
      ;(arr || []).forEach((t) => {
        if (!t?.mint) return
        if (map[t.mint]) return
        map[t.mint] = {
          mint: t.mint,
          symbol: t.symbol || t.name || t.mint.slice(0, 6),
          name: t.name || t.symbol || t.mint,
          imageUrl: t.mint === WSOL_MINT ? WSOL_LOGO_URL : t.logo,
        }
      })
    })
    return Object.values(map)
  }, [portfolio.tokensByAddress])

  const allTokens: TokenMeta[] = React.useMemo(() => {
    const byMint: Record<string, TokenMeta> = {}
    ;(tokens || []).forEach((t) => (byMint[t.mint] = t))
    portfolioTokens.forEach((t) => {
      if (!byMint[t.mint]) byMint[t.mint] = t
    })
    return Object.values(byMint)
  }, [tokens, portfolioTokens])

  // Resolve selected token metadata from portfolio tokens first, then JUP results, then fallback
  const [jupResults, setJupResults] = React.useState<TokenMeta[] | null>(null)
  const selected = React.useMemo(() => {
    if (!selectedMint) return null
    const fromAll = allTokens.find((t) => t.mint === selectedMint)
    if (fromAll) return fromAll
    const fromJup = (jupResults ?? []).find((t) => t.mint === selectedMint)
    if (fromJup) return fromJup
    return {
      mint: selectedMint,
      symbol: "Token",
      name: selectedMint,
      imageUrl: selectedMint === WSOL_MINT ? WSOL_LOGO_URL : undefined,
    } as TokenMeta
  }, [allTokens, jupResults, selectedMint])

  // Live marketcap via Pump.fun
  const { metrics, isLoading: liveLoading, error: liveError } = usePumpfunLive(selectedMint)
  React.useEffect(() => {
    if (!selectedMint) return
    wsBegin()
    return () => {
      wsEnd()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMint])
  React.useEffect(() => {
    if (metrics) wsConnected()
  }, [metrics, wsConnected])

  // Bonding progress percentage (0-100) when available
  const bondingProgress = React.useMemo(() => {
    const p = metrics?.progressPercent
    if (typeof p === "number" && isFinite(p)) {
      return Math.max(0, Math.min(100, p))
    }
    return null
  }, [metrics?.progressPercent])

  // Compute Axiom pair address from live AMM data if available, otherwise derive the canonical PDA
  const axiomPairAddress = React.useMemo(() => {
    try {
      const pool = metrics?.amm?.pool as any
      if (pool && typeof pool.toBase58 === "function") return pool.toBase58()
    } catch {}
    try {
      if (selectedMint) return deriveCanonicalPumpPoolPda({ mint: new PublicKey(selectedMint) }).toBase58()
    } catch {}
    return null
  }, [metrics, selectedMint])

  const geckoSrc = React.useMemo(() => {
    const params = "?embed=1&info=0&swaps=0&light_chart=0&chart_type=market_cap&resolution=5m&bg_color=111827"
    // Prefer real AMM pool if present; otherwise fall back to token page (works for bonding curve)
    try {
      const pool = metrics?.amm?.pool as any
      if (pool && typeof pool.toBase58 === "function") {
        return `https://www.geckoterminal.com/solana/pools/${pool.toBase58()}${params}`
      }
    } catch {}
    if (selectedMint) return `https://www.geckoterminal.com/solana/tokens/${selectedMint}${params}`
    return null
  }, [metrics, selectedMint])

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return allTokens
    return allTokens.filter((t) =>
      t.mint.toLowerCase().includes(q) ||
      (t.symbol || "").toLowerCase().includes(q) ||
      (t.name || "").toLowerCase().includes(q)
    )
  }, [allTokens, search])

  React.useEffect(() => {
    let active = true
    async function run() {
      const q = search.trim()
      // Only query JUP when user typed something and portfolio filter has no results
      if (!q || filtered.length > 0) {
        if (active) setJupResults(null)
        return
      }
      try {
        const res = await searchJupTokens(q)
        const mapped: TokenMeta[] = res.map((r) => ({
          mint: r.id,
          symbol: r.symbol || r.name || r.id.slice(0, 6),
          name: r.name || r.symbol || r.id,
          imageUrl: r.id === WSOL_MINT ? WSOL_LOGO_URL : r.icon || undefined,
          marketCapUsd: r.mcap ?? undefined,
        }))
        if (active) setJupResults(mapped)
      } catch {
        if (active) setJupResults([])
      }
    }
    run()
    return () => {
      active = false
    }
  }, [search, filtered])

  return (
    <Card className="w-full p-3">
      <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="size-9">
            <AvatarImage src={selected?.mint === WSOL_MINT ? WSOL_LOGO_URL : selected?.imageUrl} alt={selected?.symbol} />
            <AvatarFallback>{(selected?.symbol || "?").slice(0, 2)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">
              {selected ? (
                <>
                  <span>{selected.symbol}</span>
                  <span> · </span>
                  {axiomPairAddress ? (
                    <a
                      href={`https://axiom.trade/meme/${axiomPairAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {selected.name}
                    </a>
                  ) : (
                    <span>{selected.name}</span>
                  )}
                </>
              ) : (
                "Select token"
              )}
            </div>
            <div className="text-xs text-muted-foreground truncate">
              {selected?.mint || "No token selected"}
            </div>
            {bondingProgress != null && (
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 bg-muted rounded-full overflow-hidden flex-1">
                  <div className="h-full bg-green-500" style={{ width: `${bondingProgress}%` }} />
                </div>
                <div className="text-xs tabular-nums font-mono">{bondingProgress.toFixed(1)}%</div>
              </div>
            )}
          </div>
        </div>
        <div className="hidden md:flex items-center justify-center gap-2">
          <Badge variant="secondary" className="text-xs">Market Cap</Badge>
          <div className="tabular-nums font-mono text-sm">
            {metrics?.marketCapUsd != null
              ? `$${formatNumberCompact(metrics.marketCapUsd)}`
              : liveLoading
                ? "…"
                : "—"}
          </div>
        </div>
        <div className="justify-self-end">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button variant="outline">
                {selected ? "Set Token" : "Set Token"}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Select token</DialogTitle>
                <DialogDescription>Choose from your portfolio or enter a custom mint.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <Input
                  placeholder="Search tokens…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && filtered.length === 0) {
                      const v = search.trim()
                      if (v) {
                        onSelectMint(v)
                        setOpen(false)
                      }
                    }
                  }}
                />
                <ScrollArea className="h-[360px] border rounded-md">
                  <div className="p-2 space-y-1">
                    {(filtered.length ? filtered : jupResults ?? [])
                      .map((t) => (
                        <button
                          key={t.mint}
                          className="w-full flex items-center gap-3 px-2 py-2 rounded-md hover:bg-muted text-left"
                          onClick={() => {
                            onSelectMint(t.mint)
                            setOpen(false)
                          }}
                        >
                          <Avatar className="size-6">
                            <AvatarImage src={t.mint === WSOL_MINT ? WSOL_LOGO_URL : t.imageUrl} alt={t.symbol} />
                            <AvatarFallback>{(t.symbol || "?").slice(0, 2)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{t.symbol} · {t.name}</div>
                            <div className="text-xs text-muted-foreground truncate font-mono">{t.mint}</div>
                          </div>
                        </button>
                      ))}
                    {filtered.length === 0 && (jupResults?.length ?? 0) === 0 && (
                      <div className="p-2 space-y-2">
                        <div className="text-sm text-muted-foreground">No results. Use as custom mint:</div>
                        <Button
                          className="w-full"
                          disabled={!search.trim()}
                          onClick={() => {
                            const v = search.trim()
                            if (!v) return
                            onSelectMint(v)
                            setOpen(false)
                          }}
                        >
                          Use {search || "mint"}
                        </Button>
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
      {geckoSrc ? (
        <div className="mt-2 rounded-md overflow-hidden border" style={{ height: 560 }}>
          <iframe
            key={geckoSrc}
            id="geckoterminal-embed"
            title="GeckoTerminal Embed"
            src={geckoSrc}
            allow="clipboard-write"
            allowFullScreen
            style={{ width: "100%", height: "100%", border: 0 }}
          />
        </div>
      ) : (
        <div className="mt-2 rounded-md overflow-hidden border bg-muted/30 flex items-center justify-center" style={{ height: 560 }}>
          <Skeleton className="w-[90%] h-[70%]" />
        </div>
      )}
    </Card>
  )
}

function formatNumberCompact(value: number): string {
  try {
    const f = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 })
    return f.format(value)
  } catch {
    return String(value)
  }
}


