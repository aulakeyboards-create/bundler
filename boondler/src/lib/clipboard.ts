export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return false
    }

    // Try modern clipboard API first; if it fails, fall back to execCommand
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        // Intentionally swallow and try the fallback below (e.g., insecure context, permissions)
      }
    }

    // Resolve a container within the current focus scope (helps with Radix FocusScope in dialogs/menus)
    const activeEl = (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null)
    const scopeContainer = (activeEl?.closest?.(
      '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="context-menu-content"]'
    ) as HTMLElement | null) || (activeEl?.parentElement ?? document.body)

    // Fallback 1: execCommand with hidden textarea
    const textArea = document.createElement("textarea")
    textArea.value = text
    textArea.setAttribute("readonly", "")
    textArea.style.position = "fixed"
    textArea.style.left = "-9999px"
    textArea.style.top = "0"
    textArea.style.opacity = "0"
    scopeContainer.appendChild(textArea)

    const selection = document.getSelection?.()
    const selectedRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null

    textArea.focus()
    textArea.select()

    let successful = false
    try {
      successful = document.execCommand("copy")
    } catch {
      successful = false
    }

    textArea.remove()

    // Restore previous selection, if any
    try {
      if (selectedRange && selection) {
        selection.removeAllRanges()
        selection.addRange(selectedRange)
      }
    } catch {}

    if (successful) return true

    // Fallback 2: execCommand with contentEditable element (helps on iOS/Safari)
    try {
      const helper = document.createElement("div")
      helper.contentEditable = "true"
      helper.style.position = "fixed"
      helper.style.left = "-9999px"
      helper.style.top = "0"
      helper.style.opacity = "0"
      helper.innerText = text
      scopeContainer.appendChild(helper)

      const range = document.createRange()
      range.selectNodeContents(helper)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      successful = document.execCommand("copy")
      helper.remove()
      if (successful) return true
    } catch {}

    // Fallback 3: ClipboardItem API (where supported and permitted)
    try {
      const ClipboardItemCtor: any = (window as any).ClipboardItem
      if (navigator.clipboard && ClipboardItemCtor) {
        const blob = new Blob([text], { type: "text/plain" })
        const item = new ClipboardItemCtor({ "text/plain": blob })
        await navigator.clipboard.write([item])
        return true
      }
    } catch {}

    return false
  } catch (error) {
    console.error("Failed to copy text:", error)
    return false
  }
}

