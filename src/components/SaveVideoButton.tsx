import { useEffect, useState } from "react"
import { Download, Loader2, Share } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

/**
 * Getting a clip onto a phone.
 *
 * A plain download link does not work in an app added to an iPhone's Home
 * Screen: it opens the video in a viewer with no way to keep it. The share
 * sheet does — Save Video, or straight into TikTok or Instagram.
 *
 * Two taps on a phone, on purpose. Sharing a file needs the file in hand, and
 * fetching ten megabytes takes longer than the browser keeps a tap "fresh";
 * a share started after the download finishes would be refused. So the first
 * tap fetches it, and the second, still inside a tap, opens the sheet.
 * Where the share sheet cannot take files (most desktops) it is an ordinary
 * download.
 */
function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false
  try {
    return navigator.canShare({ files: [new File([new Blob()], "x.mp4", { type: "video/mp4" })] })
  } catch {
    return false
  }
}

function coarsePointer(): boolean {
  return window.matchMedia?.("(pointer: coarse)").matches ?? false
}

export function SaveVideoButton({ url, filename, label = "Save video", className }: {
  url: string
  filename: string
  label?: string
  className?: string
}) {
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const shareable = canShareFiles() && coarsePointer()

  // A different clip is a different file.
  useEffect(() => setFile(null), [url])

  if (!shareable) {
    return (
      <Button asChild size="sm" variant="outline" className={`h-10 md:h-7 text-xs gap-1.5 ${className ?? ""}`}>
        <a href={url} download={filename} onClick={e => e.stopPropagation()}>
          <Download className="size-3" /> {label}
        </a>
      </Button>
    )
  }

  const prepare = async () => {
    setLoading(true)
    try {
      const res = await fetch(url, { credentials: "same-origin" })
      if (!res.ok) throw new Error(`The video couldn't be fetched (${res.status}).`)
      const blob = await res.blob()
      setFile(new File([blob], filename, { type: blob.type || "video/mp4" }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The video couldn't be fetched.")
    } finally {
      setLoading(false)
    }
  }

  const share = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: filename })
    } catch (e) {
      // Closing the sheet is not an error worth a message.
      if ((e as DOMException)?.name !== "AbortError") toast.error("Couldn't open the share sheet. Try again.")
    }
  }

  return (
    <Button
      size="sm"
      variant={file ? "default" : "outline"}
      className={`h-10 md:h-7 text-xs gap-1.5 ${className ?? ""}`}
      disabled={loading}
      onClick={e => {
        e.stopPropagation()
        void (file ? share() : prepare())
      }}
    >
      {loading ? <Loader2 className="size-3 animate-spin" /> : file ? <Share className="size-3" /> : <Download className="size-3" />}
      {loading ? "Getting video…" : file ? "Save or share" : label}
    </Button>
  )
}
