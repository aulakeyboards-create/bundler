"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { TopBar } from "@/components/app/top-bar"
import { AppProvider } from "@/contexts/app-context"
import { useEffect } from "react"
import { toast } from "sonner"
import { useAppContext } from "@/contexts/app-context"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarRail,
} from "@/components/ui/sidebar"

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isActive = (href: string) => pathname === href

  return (
    <AppProvider>
      <AppHotkeys />
      <SidebarProvider>
        <Sidebar
          collapsible="offcanvas"
          className="group-data-[collapsible=offcanvas]:border-transparent"
        >
          <SidebarHeader>
            <SidebarGroup>
              <SidebarGroupLabel>Menu</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/")}>
                      <Link href="/">Home</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/deploy")}>
                      <Link href="/deploy">Deploy</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/trading")}>
                      <Link href="/trading">Trading</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/wallets")}>
                      <Link href="/wallets">Wallets</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/settings")}>
                      <Link href="/settings">Settings</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isActive("/help")}>
                      <Link href="/help">Help</Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarHeader>
          <SidebarSeparator />
          <SidebarContent />
          <SidebarFooter />
        </Sidebar>
        <SidebarRail />
        <SidebarInset>
          <TopBar />
          <div className="p-4 sm:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </AppProvider>
  )
}

function AppHotkeys() {
  const { refreshPortfolio, isRefreshingPortfolio } = useAppContext()
  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        if (isRefreshingPortfolio) return
        const id = toast.loading("Refreshing portfolio values…")
        await refreshPortfolio()
        toast.success("Portfolio refreshed", { id })
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [refreshPortfolio, isRefreshingPortfolio])
  return null
}


