"use client"

import { useEffect, useState } from "react"
import { Keypair } from "@solana/web3.js"
import bs58 from "bs58"
import { useAppContext } from "@/contexts/app-context"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import { copyText } from "@/lib/clipboard"

export function WalletsManager() {
  const { settings, updateSettings } = useAppContext()
  const [label, setLabel] = useState("")
  const [privateKey, setPrivateKey] = useState("")
  const [showSecret, setShowSecret] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  const wallets = settings.wallets ?? []

  function addWallet(newLabel: string, newPrivateKey: string) {
    if (!newPrivateKey) return
    // Accept either base58 secret or public key. If secret, derive pubkey; else treat as pubkey.
    let pub = newPrivateKey
    try {
      const decoded = bs58.decode(newPrivateKey)
      const kp = Keypair.fromSecretKey(decoded)
      pub = kp.publicKey.toBase58()
      // Show secure save dialog for the secret
      setShowSecret(newPrivateKey)
      // persist keypair record
      const nextKeypairs = [...(settings.keypairs ?? []), { label: newLabel || "Unnamed", address: pub, secret: newPrivateKey }]
      updateSettings({ keypairs: nextKeypairs })
    } catch {
      // Not a valid secret, assume it's a public key
    }
    updateSettings({ wallets: [...wallets, { label: newLabel || "Unnamed", address: pub }] })
    setLabel("")
    setPrivateKey("")
    toast.success("Wallet saved")
  }

  function removeWallet(idx: number) {
    const next = [...wallets]
    next.splice(idx, 1)
    updateSettings({ wallets: next })
  }

  function generateWallet() {
    const kp = Keypair.generate()
    const secret = bs58.encode(kp.secretKey)
    setShowSecret(secret)
    addWallet(label || "Generated", secret)
  }

  if (!mounted) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Wallets</CardTitle>
        <CardDescription>Add, import, or generate wallets to track.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-12 gap-2 items-end">
          <div className="col-span-3 grid gap-2">
            <Label htmlFor="wlabel">Label</Label>
            <Input id="wlabel" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="col-span-7 grid gap-2">
            <Label htmlFor="wpriv">Private Key (base58)</Label>
            <Input id="wpriv" value={privateKey} onChange={(e) => setPrivateKey(e.target.value)} placeholder="Enter or generate" />
          </div>
          <div className="col-span-2 flex gap-2">
            <Button variant="outline" onClick={() => addWallet(label, privateKey)}>
              Add
            </Button>
            <Button onClick={generateWallet}>Generate</Button>
          </div>
        </div>

        <Dialog open={!!showSecret} onOpenChange={(o) => !o && setShowSecret(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Securely save this key</DialogTitle>
              <DialogDescription>
                Copy and store this private key in a password manager. It will not be shown again.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-2 p-3 rounded-md border font-mono text-xs break-all select-all">
              {showSecret}
            </div>
            <DialogFooter>
              <Button
                onClick={async () => {
                  if (!showSecret) return
                  const ok = await copyText(showSecret)
                  if (ok) {
                    toast.success("Copied private key to clipboard")
                    return
                  }
                  // Last-resort manual fallback for restrictive environments
                  try {
                    const _ = prompt("Copy private key:", showSecret)
                    // Users can Cmd/Ctrl+C from the prompt
                    toast.message("Opened copy prompt; copy manually if needed")
                  } catch {
                    toast.error("Copy failed")
                  }
                }}
              >
                Copy
              </Button>
              <Button variant="outline" onClick={() => setShowSecret(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Separator />
        {wallets.length === 0 && (
          <div className="text-sm text-muted-foreground">No wallets added yet.</div>
        )}
      </CardContent>
    </Card>
  )
}


