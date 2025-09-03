"use client"

import { useEffect, useMemo, useState } from "react"
import { useAppContext } from "@/contexts/app-context"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card, CardContent } from "@/components/ui/card"
import { fetchMoralisPortfolio, MoralisPortfolio } from "@/lib/moralis"
import { fetchSolBalanceLamports } from "@/lib/helius"
import { fetchTokenPrices, PriceMap } from "@/lib/jup"

type WalletRow = {
  label: string
  address: string
  sol: number
  usd: number
  expanded: boolean
  tokens?: MoralisPortfolio["tokens"]
}

export function WalletsTable() {
  const { settings, solUsd } = useAppContext()
  const [rows, setRows] = useState<WalletRow[]>([])
  const [loading, setLoading] = useState(false)
  const [prices, setPrices] = useState<PriceMap>({})

  const wallets = settings.wallets ?? []

  useEffect(() => {
    let mounted = true
    async function load() {
      if (!wallets.length) return setRows([])
      setLoading(true)
      try {
        const lamportsPromises = wallets.map((w) =>
          fetchSolBalanceLamports(w.address, settings.heliusApiKey).catch(() => 0)
        )
        const lamports = await Promise.all(lamportsPromises)
        const baseRows = wallets.map((w, i) => ({
          label: w.label || "Unnamed",
          address: w.address,
          sol: lamports[i] / 1_000_000_000,
          usd: solUsd ? (lamports[i] / 1_000_000_000) * solUsd : 0,
          expanded: false,
        }))

        if (!mounted) return
        setRows(baseRows)
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => {
      mounted = false
    }
  }, [wallets, settings.heliusApiKey, solUsd])

  async function toggleExpand(idx: number) {
    const row = rows[idx]
    const next = [...rows]
    next[idx] = { ...row, expanded: !row.expanded }
    setRows(next)
    if (!row.expanded && !row.tokens && settings.moralisApiKey) {
      try {
        const data = await fetchMoralisPortfolio({
          apiKey: settings.moralisApiKey,
          address: row.address,
          network: "mainnet",
          nftMetadata: false,
          mediaItems: false,
          excludeSpam: true,
        })
        const tokenMints = [...new Set((data.tokens ?? []).map((t) => t.mint))]
        if (tokenMints.length) {
          const priceMap = await fetchTokenPrices(tokenMints)
          setPrices((p) => ({ ...p, ...priceMap }))
        }
        setRows((cur) => {
          const updated = [...cur]
          updated[idx] = { ...updated[idx], tokens: data.tokens }
          return updated
        })
      } catch {}
    }
  }

  const totalUsd = useMemo(() => rows.reduce((sum, r) => sum + (r.usd || 0), 0), [rows])

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-0 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[120px]">Label</TableHead>
                <TableHead>Public Key</TableHead>
                <TableHead className="text-right">SOL</TableHead>
                <TableHead className="text-right">USD</TableHead>
                <TableHead className="text-right w-[80px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <>
                  <TableRow key={`row-${r.address}`}>
                    <TableCell className="font-medium">{r.label}</TableCell>
                    <TableCell>
                      <button
                        className="text-sm underline underline-offset-2"
                        onClick={() => navigator.clipboard.writeText(r.address)}
                        title="Click to copy"
                      >
                        {r.address.slice(0, 4)}...{r.address.slice(-4)}
                      </button>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.sol.toFixed(4)}</TableCell>
                    <TableCell className="text-right tabular-nums">${r.usd.toFixed(2)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => toggleExpand(i)}>
                        {r.expanded ? "Hide" : "View"}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {r.expanded && (
                    <TableRow key={`expand-${r.address}`}>
                      <TableCell colSpan={5}>
                        <div className="space-y-3">
                          {(r.tokens ?? []).length === 0 && (
                            <div className="text-sm text-muted-foreground">No tokens.</div>
                          )}
                          {(r.tokens ?? []).map((t) => {
                            const price = prices[t.mint]?.usdPrice ?? 0
                            const value = Number(t.amount) * price
                            return (
                              <div key={t.mint} className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Avatar className="size-6">
                                    <AvatarImage src={t.logo} alt={t.symbol} />
                                    <AvatarFallback>{(t.symbol || "?").slice(0, 2)}</AvatarFallback>
                                  </Avatar>
                                  <a
                                    className="truncate hover:underline"
                                    href={`https://solscan.io/token/${t.mint}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {t.symbol || t.name || t.mint}
                                  </a>
                                </div>
                                <div className="tabular-nums text-right">
                                  {Number(t.amount).toFixed(4)}
                                </div>
                                <div className="tabular-nums text-right w-24">
                                  ${value.toFixed(2)}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <div className="text-sm text-muted-foreground text-right">Total: ${totalUsd.toFixed(2)}</div>
    </div>
  )
}


