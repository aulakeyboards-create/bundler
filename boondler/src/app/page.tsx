"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppContext } from "@/contexts/app-context";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function Home() {
  const { portfolio, isRefreshingPortfolio, refreshPortfolio, solUsd } = useAppContext();

  const onRefresh = async () => {
    const id = toast.loading("Refreshing portfolio values…");
    await refreshPortfolio();
    toast.success("Portfolio refreshed", { id });
  };

  const totalsUsd = portfolio.totalsUsd;
  const totalsSol = portfolio.totalsSol;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Welcome</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            This is the Home dashboard. Use the left menu to navigate.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Status</CardTitle>
            <Button size="sm" variant="secondary" onClick={onRefresh} disabled={isRefreshingPortfolio}>
              {isRefreshingPortfolio ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border p-4 grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-muted-foreground">Total SOL</div>
              <div className="text-2xl font-mono tabular-nums">{totalsSol.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Total Value (USD)</div>
              <div className="text-2xl font-mono tabular-nums">${totalsUsd.toFixed(2)}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">SOL Price (USD)</div>
              <div className="text-lg font-mono tabular-nums">{typeof solUsd === 'number' ? `$${solUsd.toFixed(2)}` : '—'}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Last Updated</div>
              <div className="text-lg font-mono tabular-nums">{portfolio.lastUpdated ? new Date(portfolio.lastUpdated).toLocaleTimeString() : '—'}</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
