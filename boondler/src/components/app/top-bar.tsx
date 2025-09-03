"use client"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useAppContext } from "@/contexts/app-context"

export function TopBar() {
  const { solUsd, isLoading } = useAppContext()
  return (
    <div className="sticky top-0 z-40 w-full">
      <div className="bg-background/80 supports-[backdrop-filter]:backdrop-blur border-b">
        <div className="grid grid-cols-3 items-center h-12 px-3 sm:px-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger />
            <span className="text-sm font-medium">Fidget Boondler V1.0.0</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <span className="text-sm">Websocket Status:</span>
            <Badge variant="secondary">Disconnected</Badge>
          </div>
          <div className="flex items-center justify-end">
            <span className="text-sm tabular-nums">
              SOL: {isLoading || solUsd == null ? "$--.--" : `$${solUsd.toFixed(2)}`}
            </span>
          </div>
        </div>
      </div>
      <Separator />
    </div>
  )
}
