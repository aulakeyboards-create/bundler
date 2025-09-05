"use client"

import { forwardRef, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

interface FileInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  buttonText?: string
  onFileSelect?: (file: File | null) => void
}

const FileInput = forwardRef<HTMLInputElement, FileInputProps>(
  ({ className, label, buttonText = "Choose File", onFileSelect, ...props }, ref) => {
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [selectedName, setSelectedName] = useState<string>("")

    const handleButtonClick = () => {
      fileInputRef.current?.click()
    }

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0] ?? null
      setSelectedName(file?.name ?? "")
      onFileSelect?.(file)
    }

    return (
      <div className="space-y-2">
        {label && <Label>{label}</Label>}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleButtonClick}
            className="shrink-0"
          >
            {buttonText}
          </Button>
          <div className="flex-1 min-w-0">
            <Input
              ref={fileInputRef}
              type="file"
              className={cn("hidden", className)}
              onChange={handleFileChange}
              {...props}
            />
            <div className="px-3 py-2 text-sm text-muted-foreground bg-muted rounded-md border truncate">
              {selectedName ? selectedName : "No file selected"}
            </div>
          </div>
        </div>
      </div>
    )
  }
)

FileInput.displayName = "FileInput"

export { FileInput }
