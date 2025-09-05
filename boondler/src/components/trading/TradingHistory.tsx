"use client"

import * as React from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ScrollArea } from "@/components/ui/scroll-area"

export type TradeEvent = {
  id: string
  ts: number
  walletLabel: string
  walletAddress: string
  tokenSymbol: string
  tokenMint: string
  side: "buy" | "sell"
  amountTokens: number
  amountSol: number
  signature?: string
}

export function TradingHistory({ events, maxHeight = 260 }: { events: TradeEvent[]; maxHeight?: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent Trades</CardTitle>
      </CardHeader>
      <CardContent className="px-6 py-4">
        {events.length === 0 ? (
          <div className="text-sm text-muted-foreground">No trades yet.</div>
        ) : (
          <ScrollArea style={{ maxHeight }}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Wallet</TableHead>
                  <TableHead>Token</TableHead>
                  <TableHead className="text-left w-[140px]">Amount (Tokens)</TableHead>
                  <TableHead className="text-left w-[120px]">Amount (SOL)</TableHead>
                  <TableHead className="text-left w-[80px]">Side</TableHead>
                  <TableHead className="text-left w-[120px]">Tx</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="truncate" title={e.walletAddress}>{e.walletLabel}</TableCell>
                    <TableCell className="truncate" title={e.tokenMint}>{e.tokenSymbol}</TableCell>
                    <TableCell>
                      <span className={`font-mono tabular-nums ${e.side === "buy" ? "text-green-600" : "text-red-600"}`}>
                        {e.amountTokens.toFixed(4)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={`font-mono tabular-nums ${e.side === "buy" ? "text-green-600" : "text-red-600"}`}>
                        {e.amountSol.toFixed(4)}
                      </span>
                    </TableCell>
                    <TableCell className={e.side === "buy" ? "text-green-600" : "text-red-600"}>{e.side.toUpperCase()}</TableCell>
                    <TableCell>
                      {e.signature ? (
                        <a
                          href={`https://solscan.io/tx/${e.signature}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-blue-600 hover:underline font-mono"
                        >
                          {e.signature.slice(0, 8)}…
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}


