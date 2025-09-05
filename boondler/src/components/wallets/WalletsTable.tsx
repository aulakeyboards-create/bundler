"use client"

import { useEffect, useMemo, useState, Fragment } from "react"
import { useAppContext } from "@/contexts/app-context"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card, CardContent } from "@/components/ui/card"
import { fetchSolBalanceLamports, fetchWalletTokensHelius } from "@/lib/helius"
import { PriceMap } from "@/lib/types"
import { formatUsd } from "@/lib/utils"
import { fetchConsolidatedTokenMeta } from "@/lib/token-meta"
import { LAMPORTS_PER_SOL } from "@/lib/constants"
import { copyText } from "@/lib/clipboard"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { ChevronDownIcon, ChevronRightIcon, CopyIcon } from "lucide-react"
import WalletTransferDialog from "@/components/wallets/WalletTransferDialog"
import { toast } from "sonner"

type WalletRow = {
  label: string
  address: string
  sol: number
  usd: number
  expanded: boolean
  tokens?: Array<{ mint: string; amount: string; logo?: string; symbol?: string; name?: string }>
}

export function WalletsTable() {
  const { settings, solUsd, updateSettings } = useAppContext()
  const [rows, setRows] = useState<WalletRow[]>([])
  const [loading, setLoading] = useState(false)
  const [prices, setPrices] = useState<PriceMap>({})
  const [secretToShow, setSecretToShow] = useState<string | null>(null)
  const [transferForAddress, setTransferForAddress] = useState<string | null>(null)

  const wallets = useMemo(() => settings.wallets ?? [], [settings.wallets])
  const SOL_MINT = "So11111111111111111111111111111111111111112"

  useEffect(() => {
    let mounted = true
    async function load() {
      if (!wallets.length) {
        if (mounted) setRows([])
        return
      }
      setLoading(true)
      try {
        const lamportsPromises = wallets.map((w) =>
          fetchSolBalanceLamports(w.address, settings.heliusApiKey).catch(() => 0)
        )
        const lamports = await Promise.all(lamportsPromises)
        const baseRows = wallets.map((w, i) => ({
          label: w.label || "Unnamed",
          address: w.address,
          sol: lamports[i] / LAMPORTS_PER_SOL,
          usd: solUsd ? (lamports[i] / LAMPORTS_PER_SOL) * solUsd : 0,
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
    if (!row.expanded && !row.tokens) {
      try {
        const tokens = await fetchWalletTokensHelius({ heliusApiKey: settings.heliusApiKey, address: row.address })
        // Filter out NFTs by excluding tokens with decimals === 0 and supply 1 if we can detect via metadata later; for now we will fetch metas and filter by interface kind
        const tokenMints = [...new Set((tokens ?? []).map((t) => t.mint))]
        let meta: Record<string, any> = {}
        if (tokenMints.length) {
          const { prices: priceMap, metaByMint } = await fetchConsolidatedTokenMeta({ heliusApiKey: settings.heliusApiKey, mints: tokenMints })
          setPrices((p) => ({ ...p, ...priceMap }))
          meta = metaByMint
        }
        setRows((cur) => {
          const updated = [...cur]
          // Filter out NFTs by kind; include fungible only
          const fungible = (tokens ?? []).filter((t) => {
            const kind = meta[t.mint]?.kind
            return kind == null || /Fungible/i.test(String(kind))
          })
          // Prepend SOL as a pseudo-asset row for visibility
          const solRow = { mint: SOL_MINT, amount: String(rows[idx].sol), logo: "/sol.png", symbol: "SOL", name: "Solana" }
          updated[idx] = {
            ...updated[idx],
            tokens: [solRow, ...fungible.map((t) => ({
              mint: t.mint,
              amount: t.amount,
              logo: meta[t.mint]?.icon,
              symbol: meta[t.mint]?.symbol,
              name: meta[t.mint]?.name,
            }))],
          }
          return updated
        })
      } catch {}
    }
  }

  const totalUsd = useMemo(() => rows.reduce((sum, r) => sum + (r.usd || 0), 0), [rows])

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="px-6 py-4 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[120px]">Label</TableHead>
                <TableHead>Public Key</TableHead>
                <TableHead className="text-left w-[120px]">SOL</TableHead>
                <TableHead className="text-left w-[100px]">USD</TableHead>
                <TableHead className="text-right w-[80px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <Fragment key={`wallet-${r.address}-${i}`}>
                  <ContextMenu>
                  <ContextMenuTrigger asChild>
                    <TableRow>
                    <TableCell className="font-medium">{r.label}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-mono break-all">{r.address}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          title="Copy public key"
                          onClick={async () => {
                            const ok = await copyText(r.address)
                            if (ok) toast.success("Public key copied")
                            else toast.error("Copy failed")
                          }}
                        >
                          <CopyIcon className="size-4" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="tabular-nums font-mono text-left w-[120px]">{r.sol.toFixed(4)}</div>
                    </TableCell>
                    <TableCell>
                      <div className="tabular-nums font-mono text-left w-[100px]">{formatUsd(r.usd)}</div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => toggleExpand(i)}>
                          {r.expanded ? (
                            <ChevronDownIcon className="size-4" />
                          ) : (
                            <ChevronRightIcon className="size-4" />
                          )}
                        </Button>
                          <ContextMenuContent>
                            <ContextMenuItem
                              onClick={async () => {
                                const name = prompt("Rename wallet label", r.label)
                                if (name != null) {
                                  const nextWallets = (settings.wallets ?? []).map((w, idx) => idx === i ? { ...w, label: name } : w)
                                  updateSettings({ wallets: nextWallets })
                                  setRows((cur) => cur.map((row, idx) => idx === i ? { ...row, label: name } : row))
                                }
                              }}
                            >
                              Rename
                            </ContextMenuItem>
                            <ContextMenuItem
                              onClick={() => {
                                setTransferForAddress(r.address)
                              }}
                            >
                              Transfer
                            </ContextMenuItem>
                            <ContextMenuItem
                              onSelect={async (e) => {
                                // Keep menu open until copy resolves to preserve user activation context
                                e.preventDefault?.()
                                const secret = (settings.keypairs ?? []).find((kp) => kp.address === r.address)?.secret
                                if (!secret) {
                                  toast.error("No private key stored for this wallet")
                                  return
                                }
                                const ok = await copyText(secret)
                                if (ok) {
                                  toast.success("Private key copied")
                                } else {
                                  // Fallback: show secret in a dialog so user can copy manually
                                  setSecretToShow(secret)
                                  toast.message("Copy failed automatically. Showing key to copy manually")
                                }
                              }}
                            >
                              Copy private key
                            </ContextMenuItem>
                            <ContextMenuItem
                              onClick={() => {
                                const url = `https://solscan.io/account/${r.address}`
                                if (typeof window !== "undefined") window.open(url, "_blank")
                              }}
                            >
                              View on Solscan
                            </ContextMenuItem>
                            <ContextMenuItem
                              onClick={() => {
                                const confirmRemove = confirm("Remove this wallet?")
                                if (!confirmRemove) return
                                const nextWallets = (settings.wallets ?? []).filter((_, idx) => idx !== i)
                                const nextKeypairs = (settings.keypairs ?? []).filter((kp) => kp.address !== r.address)
                                updateSettings({ wallets: nextWallets, keypairs: nextKeypairs })
                                setRows((cur) => cur.filter((_, idx) => idx !== i))
                              }}
                            >
                              Remove
                            </ContextMenuItem>
                          </ContextMenuContent>
                      </div>
                    </TableCell>
                    </TableRow>
                  </ContextMenuTrigger>
                  </ContextMenu>
                  {r.expanded && (
                    <TableRow>
                      <TableCell colSpan={5}>
                        {(r.tokens ?? []).length === 0 ? (
                          <div className="text-sm text-muted-foreground">No tokens.</div>
                        ) : (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Assets</TableHead>
                                <TableHead className="text-left w-[120px]">Amount</TableHead>
                                <TableHead className="text-left w-[100px]">USD</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {(r.tokens ?? []).map((t) => {
                                const price = t.mint === SOL_MINT ? (solUsd ?? 0) : (prices[t.mint]?.usdPrice ?? 0)
                                const value = Number(t.amount) * price
                                return (
                                  <TableRow key={t.mint}>
                                    <TableCell>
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
                                    </TableCell>
                                    <TableCell>
                                      <div className="tabular-nums font-mono text-left w-[120px]">
                                        {Number(t.amount).toFixed(4)}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      <div className="tabular-nums font-mono text-left w-[100px]">{formatUsd(value)}</div>
                                    </TableCell>
                                  </TableRow>
                                )
                              })}
                            </TableBody>
                          </Table>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <div className="text-sm text-muted-foreground text-right">Total: {formatUsd(totalUsd)}</div>

      {/* Manual copy fallback dialog */}
      <Dialog open={!!secretToShow} onOpenChange={(o) => !o && setSecretToShow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy private key</DialogTitle>
            <DialogDescription>
              Copy and store this private key in a password manager.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 p-3 rounded-md border font-mono text-xs break-all select-all">
            {secretToShow}
          </div>
          <DialogFooter>
            <Button
              onClick={async () => {
                if (!secretToShow) return
                const ok = await copyText(secretToShow)
                if (ok) {
                  toast.success("Private key copied")
                } else {
                  toast.error("Copy failed")
                }
              }}
            >
              Copy
            </Button>
            <Button variant="outline" onClick={() => setSecretToShow(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer Dialog */}
      <WalletTransferDialog
        open={!!transferForAddress}
        onOpenChange={(o) => !o && setTransferForAddress(null)}
        sourceAddress={transferForAddress}
      />
    </div>
  )
}


