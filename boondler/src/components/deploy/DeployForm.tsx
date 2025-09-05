"use client"

import { useEffect, useMemo, useState, useRef } from "react"
import { Keypair } from "@solana/web3.js"
import bs58 from "bs58"
import { useAppContext } from "@/contexts/app-context"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { FileInput } from "@/components/ui/file-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Globe, Twitter, Send } from "lucide-react"
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
  SheetClose,
} from "@/components/ui/sheet"
import { toast } from "sonner"
import { useTransactionToasts } from "@/hooks/use-transaction-toasts"
import { deployViaPumpPortal, buildAndSignPumpPortalBundle, simulateBundleWithHelius } from "@/lib/pump-portal"
import { simulateSequentialBuysSOL, DEFAULT_CURVE_PARAMS } from "@/lib/pump-curve"
import { formatNumberCompact } from "@/lib/utils"

const LAMPORTS_PER_SOL = 1_000_000_000

type SocialLinks = {
  twitter?: string
  telegram?: string
  website?: string
}

type BundleRow = {
  address: string
  label: string
  include: boolean
  solAmount: string
}

export default function DeployForm() {
  const { settings, portfolio, deployDraft, updateDeployDraft, resetDeployDraft } = useAppContext()
  const wallets = settings.wallets ?? []

  const [tokenName, setTokenName] = useState(deployDraft.tokenName)
  const [ticker, setTicker] = useState(deployDraft.ticker)
  const [description, setDescription] = useState(deployDraft.description)
  const [social, setSocial] = useState<SocialLinks>(deployDraft.social || {})
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(deployDraft.imageDataUrl)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [mintMode, setMintMode] = useState<"random" | "custom" | "vanity">("random")
  const [customMintSecret, setCustomMintSecret] = useState<string>("")
  const [vanityPrefix, setVanityPrefix] = useState<string>("")
  const [vanitySuffix, setVanitySuffix] = useState<string>("")
  const [vanitySearching, setVanitySearching] = useState(false)
  const [foundVanitySecret, setFoundVanitySecret] = useState<string>("")
  const vanityAbortRef = useRef(false)
  const [vanityTries, setVanityTries] = useState(0)
  const [vanityRate, setVanityRate] = useState(0)

  function deriveMintPubkeyFromSecret(secret: string): string | null {
    try {
      if (!secret || typeof secret !== "string") return null
      const decoded = bs58.decode(secret.trim())
      const kp = Keypair.fromSecretKey(decoded)
      return kp.publicKey.toBase58()
    } catch {
      return null
    }
  }

  const derivedMintPubkey = useMemo(() => {
    if (mintMode === "custom") return deriveMintPubkeyFromSecret(customMintSecret)
    if (mintMode === "vanity") return deriveMintPubkeyFromSecret(foundVanitySecret)
    return null
  }, [mintMode, customMintSecret, foundVanitySecret])

  const [deployerAddress, setDeployerAddress] = useState<string>(deployDraft.deployerAddress || wallets[0]?.address || "")
  const [deployerBuySol, setDeployerBuySol] = useState<string>(deployDraft.deployerBuySol || "")

  const [bundle, setBundle] = useState<BundleRow[]>(() =>
    (wallets || []).map((w) => {
      const saved = deployDraft.bundleByAddress?.[w.address]
      return { address: w.address, label: w.label || "Unnamed", include: Boolean(saved?.include), solAmount: saved?.solAmount || "" }
    })
  )

  useEffect(() => {
    // Sync when wallets list changes
    const next = (wallets || []).map((w) => {
      const prev = bundle.find((b) => b.address === w.address)
      return prev ?? { address: w.address, label: w.label || "Unnamed", include: false, solAmount: "" }
    })
    setBundle(next)
    if (!deployerAddress && wallets[0]?.address) setDeployerAddress(wallets[0].address)
  }, [wallets])

  const nonDeployerBundle = useMemo(() => bundle.filter((b) => b.address !== deployerAddress), [bundle, deployerAddress])

  function getSol(address: string) {
    const lamports = portfolio?.lamportsByAddress?.[address] ?? 0
    return lamports / LAMPORTS_PER_SOL
  }

  function shortAddress(addr: string) {
    if (!addr) return ""
    return `${addr.slice(0, 4)}…${addr.slice(-4)}`
  }

  const selectedBundle = useMemo(
    () => bundle.filter((b) => b.address !== deployerAddress && b.include),
    [bundle, deployerAddress]
  )

  const totalSolToSpend = useMemo(
    () => (Number(deployerBuySol) || 0) + selectedBundle.reduce((s, r) => s + (Number(r.solAmount) || 0), 0),
    [deployerBuySol, selectedBundle]
  )

  const [isReviewOpen, setIsReviewOpen] = useState(false)
  const [isDeploying, setIsDeploying] = useState(false)
  const [isSimulating, setIsSimulating] = useState(false)
  const txToasts = useTransactionToasts()

  // Curve estimates using references (sequential price impact)
  const buySequenceSol = useMemo(() => {
    const d = Number(deployerBuySol) || 0
    const arr = selectedBundle.map((b) => Number(b.solAmount) || 0)
    return [d, ...arr].slice(0, 10)
  }, [deployerBuySol, selectedBundle])

  const curveEstimates = useMemo(() => {
    if (buySequenceSol.every((v) => !v)) return null
    // Use default reference params; could later switch to live account values
    return simulateSequentialBuysSOL(buySequenceSol, {
      virtualSolReserves: DEFAULT_CURVE_PARAMS.virtualSolReserves,
      virtualTokenReserves: DEFAULT_CURVE_PARAMS.virtualTokenReserves,
      curveFee: 0.01,
      extraFee: 0.005,
      curveSupply: DEFAULT_CURVE_PARAMS.curveSupply,
      totalSupply: DEFAULT_CURVE_PARAMS.totalSupply,
    })
  }, [buySequenceSol])

  const onImageSelected = (file: File | null) => {
    setImageFile(file)
    if (!file) {
      setImageDataUrl(null)
      updateDeployDraft({ imageDataUrl: null })
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const data = String(reader.result)
      setImageDataUrl(data)
      updateDeployDraft({ imageDataUrl: data })
    }
    reader.readAsDataURL(file)
  }

  // Persist to deployDraft when local state changes
  useEffect(() => { updateDeployDraft({ tokenName }) }, [tokenName])
  useEffect(() => { updateDeployDraft({ ticker }) }, [ticker])
  useEffect(() => { updateDeployDraft({ description }) }, [description])
  useEffect(() => { updateDeployDraft({ social }) }, [social])
  useEffect(() => { updateDeployDraft({ deployerAddress }) }, [deployerAddress])
  useEffect(() => { updateDeployDraft({ deployerBuySol }) }, [deployerBuySol])
  useEffect(() => {
    const bundleByAddress = Object.fromEntries(bundle.map(b => [b.address, { include: b.include, solAmount: b.solAmount }]))
    updateDeployDraft({ bundleByAddress })
  }, [bundle])

  async function handleConfirmDeploy() {
    if (isDeploying) return
    // Basic validations
    if (!tokenName.trim() || !ticker.trim()) {
      toast.error("Please enter token name and ticker")
      return
    }
    if (!deployerAddress) {
      toast.error("Select a deployer wallet")
      return
    }
    const deployerBuy = Number(deployerBuySol) || 0
    const bundleBuys = selectedBundle.map((b) => ({ address: b.address, buySol: Number(b.solAmount) || 0 }))
    const total = deployerBuy + bundleBuys.reduce((s, r) => s + r.buySol, 0)
    if (total <= 0) {
      toast.error("Enter a buy amount in SOL for at least one wallet")
      return
    }
    if (!imageFile && !imageDataUrl) {
      toast.error("Please select an image for metadata")
      return
    }
    // Build secrets map
    const secretsByAddress: Record<string, string> = {}
    for (const kp of (settings.keypairs ?? [])) {
      if (kp.address && kp.secret) secretsByAddress[kp.address] = kp.secret
    }
    const participants = [deployerAddress, ...bundleBuys.filter((b) => b.buySol > 0).map((b) => b.address)].slice(0, 10)
    const missingSecrets = participants.filter((addr) => !secretsByAddress[addr])
    if (missingSecrets.length) {
      toast.error(`Missing private key for: ${missingSecrets.map(shortAddress).join(", ")}. Add keys in Wallets.`)
      return
    }
    setIsDeploying(true)
    try {
      const toastId = txToasts.show("Preparing bundle…", "Uploading metadata and building transactions")
      const result = await deployViaPumpPortal({
        metadata: {
          name: tokenName.trim(),
          symbol: ticker.trim(),
          description: description.trim(),
          twitter: social.twitter?.trim() || undefined,
          telegram: social.telegram?.trim() || undefined,
          website: social.website?.trim() || undefined,
          file: imageFile || imageDataUrl,
        },
        deployer: { address: deployerAddress, buySol: deployerBuy },
        bundle: bundleBuys,
        secretsByAddress,
        slippagePercent: settings.trading?.defaultSlippagePercent ?? 10,
        priorityFeeFirst: settings.transaction?.bribe ?? 0.0001,
        priorityFeeRest: settings.transaction?.fee ?? 0.00005,
        mintSecretBase58: mintMode === "custom" ? (customMintSecret || undefined) : (mintMode === "vanity" ? (foundVanitySecret || undefined) : undefined),
      })
      try { console.log("PumpPortal result", result) } catch {}
      const bundleUrl = result.bundleId ? `https://explorer.jito.wtf/bundle/${result.bundleId}` : undefined
      txToasts.success(
        toastId,
        "Bundle sent to Jito",
        result.bundleId ? `Mint ${result.mint}` : `Mint ${result.mint}`,
        bundleUrl ? { label: "Open bundle", onClick: () => window.open(bundleUrl, "_blank", "noopener,noreferrer") } : undefined,
      )
      if (result.signatures?.length) {
        const url = `https://solscan.io/tx/${result.signatures[0]}`
        toast.message(`First tx: ${url}`)
      }
      setIsReviewOpen(false)
    } catch (e: any) {
      toast.error(e?.message ?? "Deployment failed")
    } finally {
      setIsDeploying(false)
    }
  }

  async function handleSimulate() {
    if (isSimulating || isDeploying) return
    if (!settings.heliusApiKey?.trim()) {
      toast.error("Enter Helius API key in Settings to simulate")
      return
    }
    // Reuse validations like deploy
    if (!tokenName.trim() || !ticker.trim()) { toast.error("Please enter token name and ticker"); return }
    if (!deployerAddress) { toast.error("Select a deployer wallet"); return }
    const deployerBuy = Number(deployerBuySol) || 0
    const bundleBuys = selectedBundle.map((b) => ({ address: b.address, buySol: Number(b.solAmount) || 0 }))
    const total = deployerBuy + bundleBuys.reduce((s, r) => s + r.buySol, 0)
    if (total <= 0) { toast.error("Enter a buy amount in SOL for at least one wallet"); return }
    if (!imageFile && !imageDataUrl) { toast.error("Please select an image for metadata"); return }

    const secretsByAddress: Record<string, string> = {}
    for (const kp of (settings.keypairs ?? [])) { if (kp.address && kp.secret) secretsByAddress[kp.address] = kp.secret }
    const participants = [deployerAddress, ...bundleBuys.filter((b) => b.buySol > 0).map((b) => b.address)].slice(0, 10)
    const missingSecrets = participants.filter((addr) => !secretsByAddress[addr])
    if (missingSecrets.length) { toast.error(`Missing private key for: ${missingSecrets.map(shortAddress).join(", ")}. Add keys in Wallets.`); return }

    setIsSimulating(true)
    try {
      toast.message("Building & signing bundle for simulation…")
      const built = await buildAndSignPumpPortalBundle({
        metadata: {
          name: tokenName.trim(),
          symbol: ticker.trim(),
          description: description.trim(),
          twitter: social.twitter?.trim() || undefined,
          telegram: social.telegram?.trim() || undefined,
          website: social.website?.trim() || undefined,
          file: imageFile || imageDataUrl,
        },
        deployer: { address: deployerAddress, buySol: deployerBuy },
        bundle: bundleBuys,
        secretsByAddress,
        slippagePercent: settings.trading?.defaultSlippagePercent ?? 10,
        priorityFeeFirst: settings.transaction?.bribe ?? 0.0001,
        priorityFeeRest: settings.transaction?.fee ?? 0.00005,
        mintSecretBase58: mintMode === "custom" ? (customMintSecret || undefined) : (mintMode === "vanity" ? (foundVanitySecret || undefined) : undefined),
      }, { maxParticipants: 10 })

      const sim = await simulateBundleWithHelius({
        apiKey: settings.heliusApiKey.trim(),
        encodedSignedTransactionsBs58: built.encodedSignedTransactionsBs58,
      })
      try { console.log("Helius simulateBundle result", sim) } catch {}
      if (sim?.result?.err) {
        toast.error("Simulation failed. Check console for details.")
      } else {
        const slot = sim?.result?.context?.slot
        const units = sim?.result?.unitsConsumed
        toast.success(`Simulation OK • slot ${slot ?? "?"} • units ${units ?? "?"}`)
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Simulation failed")
    } finally {
      setIsSimulating(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Token Metadata</CardTitle>
          <CardDescription>Enter basic info and optional links.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="tokenName">Token name</Label>
            <Input id="tokenName" value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder="e.g. Inky Bundler" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ticker">Ticker</Label>
            <Input id="ticker" value={ticker} onChange={(e) => setTicker(e.target.value.toUpperCase())} placeholder="e.g. INKY" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="twitter">Twitter</Label>
              <Input id="twitter" value={social.twitter ?? ""} onChange={(e) => setSocial((s) => ({ ...s, twitter: e.target.value }))} placeholder="https://twitter.com/..." />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="telegram">Telegram</Label>
              <Input id="telegram" value={social.telegram ?? ""} onChange={(e) => setSocial((s) => ({ ...s, telegram: e.target.value }))} placeholder="https://t.me/..." />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="website">Website</Label>
              <Input id="website" value={social.website ?? ""} onChange={(e) => setSocial((s) => ({ ...s, website: e.target.value }))} placeholder="https://example.com" />
            </div>
          </div>
          {/* Mint options */}
          <div className="grid gap-2">
            <Label>Mint keypair</Label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant={mintMode === "random" ? "default" : "outline"} onClick={() => setMintMode("random")}>Random</Button>
              <Button type="button" variant={mintMode === "custom" ? "default" : "outline"} onClick={() => setMintMode("custom")}>Custom</Button>
              <Button type="button" variant={mintMode === "vanity" ? "default" : "outline"} onClick={() => setMintMode("vanity")}>Vanity</Button>
            </div>
            {mintMode === "custom" && (
              <div className="grid gap-2">
                <Label htmlFor="mintSecret">Mint private key (base58)</Label>
                <Input id="mintSecret" placeholder="base58 secret key" value={customMintSecret} onChange={(e) => setCustomMintSecret(e.target.value)} />
                <div className="text-xs text-muted-foreground">
                  {customMintSecret
                    ? (deriveMintPubkeyFromSecret(customMintSecret) ? (
                        <span>Derived pubkey: <span className="font-mono">{deriveMintPubkeyFromSecret(customMintSecret)}</span></span>
                      ) : (
                        <span>Invalid secret</span>
                      ))
                    : <span>Paste a base58 secret to preview pubkey</span>}
                </div>
              </div>
            )}
            {mintMode === "vanity" && (
              <div className="grid md:grid-cols-3 gap-2 items-end">
                <div className="grid gap-2">
                  <Label htmlFor="vanityPrefix">Prefix</Label>
                  <Input id="vanityPrefix" placeholder="e.g. SOL" value={vanityPrefix} onChange={(e) => setVanityPrefix(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="vanitySuffix">Suffix</Label>
                  <Input id="vanitySuffix" placeholder="e.g. MOON" value={vanitySuffix} onChange={(e) => setVanitySuffix(e.target.value)} />
                </div>
                <div className="flex gap-2">
                  <Button type="button" onClick={async () => {
                    setVanitySearching(true)
                    vanityAbortRef.current = false
                    setVanityTries(0)
                    setVanityRate(0)
                    try {
                      const { Keypair } = await import("@solana/web3.js")
                      const bs58 = (await import("bs58")).default
                      const targetPrefix = (vanityPrefix || "").trim()
                      const targetSuffix = (vanitySuffix || "").trim()
                      if (!targetPrefix && !targetSuffix) { toast.error("Enter prefix or suffix"); return }
                      let tries = 0
                      const start = Date.now()
                      while (true) {
                        const kp = Keypair.generate()
                        const base58 = kp.publicKey.toBase58()
                        const okPrefix = targetPrefix ? base58.startsWith(targetPrefix) : true
                        const okSuffix = targetSuffix ? base58.endsWith(targetSuffix) : true
                        if (okPrefix && okSuffix) {
                          setFoundVanitySecret(bs58.encode(kp.secretKey))
                          toast.success(`Found after ${tries.toLocaleString()} tries in ${((Date.now()-start)/1000).toFixed(1)}s`)
                          break
                        }
                        tries++
                        // Yield occasionally to keep UI responsive
                        if (tries % 500 === 0) {
                          const elapsed = Math.max(1, Date.now() - start)
                          setVanityTries(tries)
                          setVanityRate((tries * 1000) / elapsed)
                          await new Promise(r => setTimeout(r, 0))
                          if (vanityAbortRef.current) break
                        }
                        if (vanityAbortRef.current) break
                      }
                    } catch (e: any) {
                      toast.error(e?.message ?? "Vanity search failed")
                    } finally {
                      setVanitySearching(false)
                    }
                  }} disabled={vanitySearching} aria-busy={vanitySearching}>{vanitySearching ? "Searching…" : "Grind"}</Button>
                  <Button type="button" variant="outline" onClick={() => { vanityAbortRef.current = true; setFoundVanitySecret(""); setVanitySearching(false); setVanityTries(0); setVanityRate(0) }}>{vanitySearching ? "Stop" : "Clear"}</Button>
                </div>
                {(vanitySearching || vanityTries > 0) && (
                  <div className="md:col-span-3 text-xs text-muted-foreground">
                    <VanityProgress tries={vanityTries} rate={vanityRate} prefix={vanityPrefix} suffix={vanitySuffix} />
                  </div>
                )}
                {foundVanitySecret && (
                  <div className="md:col-span-3 grid gap-1">
                    <div className="text-xs text-muted-foreground">Found mint secret (base58):</div>
                    <div className="p-2 rounded border font-mono text-xs break-all select-all">{foundVanitySecret}</div>
                    {derivedMintPubkey && (
                      <div className="text-xs text-muted-foreground">Derived pubkey: <span className="font-mono">{derivedMintPubkey}</span></div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="grid gap-2">
            <FileInput
              id="image"
              accept="image/*"
              onFileSelect={onImageSelected}
              label="Image"
            />
          </div>
        </CardContent>
      </Card>

      {/* Live preview */}
      <div className="flex flex-col gap-4 h-full">
        <Card className="py-3 flex-1">
          <CardHeader>
            <CardTitle>Preview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 md:items-stretch">
              {/* Left: token preview */}
              <div className="grid grid-cols-[auto,1fr] gap-4 h-full">
                <div className="relative size-16 overflow-hidden rounded-xl border">
                  {imageDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageDataUrl} alt="token" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full grid place-items-center text-xs text-muted-foreground">No image</div>
                  )}
                </div>
                <div className="min-w-0 flex flex-col h-full pb-6">
                  <div>
                    <div className="font-semibold truncate">{tokenName || "Token name"}</div>
                    <div className="text-muted-foreground text-sm">{ticker || "TICK"}</div>
                    <div className="mt-2 text-sm text-muted-foreground whitespace-pre-wrap break-words">
                      {description || "Description will appear here."}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <a
                        href={social.twitter || undefined}
                        target="_blank"
                        rel="noreferrer"
                        className={`rounded-md border p-1 ${social.twitter ? "hover:bg-accent" : "opacity-40 pointer-events-none"}`}
                        title="Twitter"
                      >
                        <Twitter className="size-4" />
                      </a>
                      <a
                        href={social.telegram || undefined}
                        target="_blank"
                        rel="noreferrer"
                        className={`rounded-md border p-1 ${social.telegram ? "hover:bg-accent" : "opacity-40 pointer-events-none"}`}
                        title="Telegram"
                      >
                        <Send className="size-4" />
                      </a>
                      <a
                        href={social.website || undefined}
                        target="_blank"
                        rel="noreferrer"
                        className={`rounded-md border p-1 ${social.website ? "hover:bg-accent" : "opacity-40 pointer-events-none"}`}
                        title="Website"
                      >
                        <Globe className="size-4" />
                      </a>
                    </div>
                  </div>
                  <div className="flex-1" />
                </div>
                {/* Totals spanning both columns to sit further left */}
                <div className="col-span-2 mt-2">
                  <div className="rounded-md border p-2 flex items-center justify-between w-full">
                    <div className="text-sm font-medium">Total</div>
                    <div className="flex items-baseline gap-2">
                      <div className="tabular-nums font-mono text-sm">{totalSolToSpend.toFixed(3)} SOL</div>
                      <div className="text-xs text-muted-foreground">
                        {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.totals.tokensOut)} • ${curveEstimates.totals.pctOfCurve.toFixed(3)}%` : "—"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: compact summary using the negative space */}
              <div className="space-y-3">
                <div className="text-sm font-medium">Deployment Summary</div>
                <div className="rounded-md border p-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{(wallets.find(w => w.address === deployerAddress)?.label) || "Select deployer"}</div>
                      <div className="text-muted-foreground text-xs">{shortAddress(deployerAddress)}</div>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums font-mono text-sm">{Number(deployerBuySol || 0).toFixed(3)} SOL</div>
                      <div className="text-xs text-muted-foreground">
                        {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.allocations[0]?.tokensOut ?? 0)} • ${(curveEstimates.allocations[0]?.pctOfCurve ?? 0).toFixed(3)}%` : "% supply: —"}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="rounded-md border">
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">Bundle wallets</div>
                  <ScrollArea className="h-56">
                    <div className="divide-y">
                      {bundle.filter(b => b.address !== deployerAddress && b.include).length === 0 ? (
                        <div className="p-2 text-xs text-muted-foreground">No bundle wallets selected.</div>
                      ) : (
                        bundle.filter(b => b.address !== deployerAddress && b.include).map((b) => (
                          <div key={b.address} className="flex items-center justify-between gap-3 px-2 py-2">
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{b.label || "Unnamed"}</div>
                              <div className="text-muted-foreground text-xs">{shortAddress(b.address)}</div>
                            </div>
                            <div className="text-right">
                              <div className="tabular-nums font-mono text-sm">{Number(b.solAmount || 0).toFixed(3)} SOL</div>
                              <div className="text-xs text-muted-foreground">
                                {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.allocations[selectedBundle.findIndex(x => x.address === b.address) + 1]?.tokensOut ?? 0)} • ${(curveEstimates.allocations[selectedBundle.findIndex(x => x.address === b.address) + 1]?.pctOfCurve ?? 0).toFixed(3)}%` : "% supply: —"}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </div>
                
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Deployer */}
        <Card className="py-3">
          <CardHeader>
            <CardTitle>Deployer</CardTitle>
            <CardDescription>Choose deployer wallet and buy amount.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-2">
              <Label>Deployer wallet</Label>
              <Select value={deployerAddress} onValueChange={setDeployerAddress}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a wallet" />
                </SelectTrigger>
                <SelectContent>
                  {wallets.map((w) => (
                    <SelectItem key={w.address} value={w.address}>
                      <span className="font-medium">{w.label || "Unnamed"}</span>
                      <span className="text-muted-foreground"> — {w.address.slice(0, 4)}…{w.address.slice(-4)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground tabular-nums">Balance: {getSol(deployerAddress).toFixed(4)} SOL</div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="deployerBuy">Deployer buy (SOL)</Label>
              <Input id="deployerBuy" type="number" inputMode="decimal" step="0.001" value={deployerBuySol} onChange={(e) => setDeployerBuySol(e.target.value)} placeholder="0.00" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bundle selection */}
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Bundle Wallets</CardTitle>
          <CardDescription>Select wallets (excluding deployer) and input SOL to buy.</CardDescription>
        </CardHeader>
        <CardContent>
          {nonDeployerBundle.length === 0 ? (
            <div className="text-sm text-muted-foreground">No other wallets available.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[60px]"></TableHead>
                  <TableHead>Wallet</TableHead>
                  <TableHead className="w-[120px] text-left">SOL</TableHead>
                  <TableHead className="w-[200px] text-left">Buy (SOL)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nonDeployerBundle.map((b) => (
                  <TableRow key={b.address}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={b.include}
                          onCheckedChange={(v) =>
                            setBundle((cur) => cur.map((row) => (row.address === b.address ? { ...row, include: Boolean(v) } : row)))
                          }
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col min-w-0">
                        <div className="font-medium truncate">{b.label || "Unnamed"}</div>
                        <div className="text-muted-foreground text-xs font-mono truncate">{b.address}</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="tabular-nums font-mono text-left w-[120px]">{getSol(b.address).toFixed(4)}</div>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        placeholder="0.00"
                        value={b.solAmount}
                        onChange={(e) =>
                          setBundle((cur) => cur.map((row) => (row.address === b.address ? { ...row, solAmount: e.target.value } : row)))
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Submit row (stub) */}
      <div className="md:col-span-2 flex justify-end gap-3">
        <Button variant="outline" type="button" onClick={() => {
          resetDeployDraft()
          setTokenName("")
          setTicker("")
          setDescription("")
          setSocial({})
          setImageDataUrl(null)
          setImageFile(null)
          setDeployerBuySol("")
          setBundle((cur) => cur.map((r) => ({ ...r, include: false, solAmount: "" })))
        }}>Reset</Button>
        <Sheet open={isReviewOpen} onOpenChange={setIsReviewOpen}>
          <SheetTrigger asChild>
            <Button type="button">Review & Deploy</Button>
          </SheetTrigger>
          <SheetContent side="bottom">
            <div className="mx-auto w-full max-w-3xl">
              <SheetHeader>
                <SheetTitle>Review Deployment</SheetTitle>
                <SheetDescription>Confirm the configuration before deploying.</SheetDescription>
              </SheetHeader>
              <div className="p-4 pt-0 space-y-4">
                {/* Token summary */}
                <div className="flex items-start gap-3">
                  <div className="relative size-12 overflow-hidden rounded-md border">
                    {imageDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageDataUrl} alt="token" className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full grid place-items-center text-[10px] text-muted-foreground">No image</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{tokenName || "Token name"} <span className="text-muted-foreground">({ticker || "TICK"})</span></div>
                    <div className="text-muted-foreground text-sm line-clamp-2">{description || "Description will appear here."}</div>
                  </div>
                </div>

                {/* Deployer row */}
                <div className="rounded-md border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{(wallets.find(w => w.address === deployerAddress)?.label) || "Deployer"}</div>
                      <div className="text-muted-foreground text-xs">{shortAddress(deployerAddress)}</div>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums font-mono">{(Number(deployerBuySol) || 0).toFixed(3)} SOL</div>
                      <div className="text-xs text-muted-foreground">
                        {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.allocations[0]?.tokensOut ?? 0)} • ${(curveEstimates.allocations[0]?.pctOfCurve ?? 0).toFixed(3)}%` : "% supply: —"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bundle list */}
                <div className="rounded-md border">
                  <div className="px-3 py-2 text-xs text-muted-foreground">Bundle wallets</div>
                  <ScrollArea className="h-56">
                    <div className="divide-y">
                      {selectedBundle.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">No bundle wallets selected.</div>
                      ) : (
                        selectedBundle.map((b, i) => (
                          <div key={b.address} className="flex items-center justify-between gap-3 px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{b.label || "Unnamed"}</div>
                              <div className="text-muted-foreground text-xs">{shortAddress(b.address)}</div>
                            </div>
                            <div className="text-right">
                              <div className="tabular-nums font-mono text-sm">{Number(b.solAmount || 0).toFixed(3)} SOL</div>
                              <div className="text-xs text-muted-foreground">
                                {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.allocations[i + 1]?.tokensOut ?? 0)} • ${(curveEstimates.allocations[i + 1]?.pctOfCurve ?? 0).toFixed(3)}%` : "% supply: —"}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </div>

                {/* Totals */}
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div className="text-sm font-medium">Total</div>
                  <div className="flex items-baseline gap-3">
                    <div className="tabular-nums font-mono">{totalSolToSpend.toFixed(3)} SOL</div>
                    <div className="text-xs text-muted-foreground">
                      {curveEstimates ? `≈ ${formatNumberCompact(curveEstimates.totals.tokensOut)} • ${curveEstimates.totals.pctOfCurve.toFixed(3)}%` : "—"}
                    </div>
                  </div>
                </div>
              </div>
              <SheetFooter>
                <Button variant="secondary" onClick={handleSimulate} disabled={isSimulating || isDeploying} aria-busy={isSimulating}>
                  {isSimulating ? "Simulating…" : "Simulate"}
                </Button>
                <Button onClick={handleConfirmDeploy} disabled={isDeploying} aria-busy={isDeploying}>
                  {isDeploying ? "Deploying…" : "Confirm & Deploy"}
                </Button>
                <SheetClose asChild>
                  <Button variant="outline">Cancel</Button>
                </SheetClose>
              </SheetFooter>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}

function VanityProgress({ tries, rate, prefix, suffix }: { tries: number; rate: number; prefix: string; suffix: string }) {
  // Rough probability estimate assuming base58 alphabet length 58
  const alphabet = 58
  const pref = (prefix || "").length
  const suff = (suffix || "").length
  const targetSpace = Math.pow(alphabet, pref + suff)
  const p = targetSpace > 0 ? 1 / targetSpace : 0
  const expectedTries = p > 0 ? 1 / p : Infinity
  const eta = rate > 0 ? (Math.max(0, expectedTries - tries) / rate) : Infinity
  const etaText = !isFinite(eta) ? "—" : `${Math.floor(eta)}s` 
  const rateText = !isFinite(rate) ? "0/s" : `${Math.round(rate).toLocaleString()}/s`
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>Tries: <span className="font-mono">{tries.toLocaleString()}</span></span>
      <span>Rate: <span className="font-mono">{rateText}</span></span>
      <span>ETA (expected): <span className="font-mono">{etaText}</span></span>
    </div>
  )
}


