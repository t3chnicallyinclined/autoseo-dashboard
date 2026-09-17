import { useQuery } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { liveApi } from "@/lib/live"

/** What beta testers sent from the Feedback button, newest first. The operator's. */
export function FeedbackInbox() {
  const q = useQuery({ queryKey: ["feedback"], queryFn: liveApi.listFeedback, refetchInterval: 60_000 })
  const items = q.data?.feedback ?? []

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-sm">Feedback {items.length > 0 && <span className="text-muted-foreground font-normal">· {items.length}</span>}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        {q.isError && <p className="text-xs text-red-400">{q.error.message}</p>}
        {!q.isPending && items.length === 0 && (
          <p className="text-xs text-muted-foreground">Nothing yet. Testers send it with the Feedback button at the top of every page.</p>
        )}
        {items.map(f => (
          <div key={f.id} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              <span className="text-foreground">{f.email ?? "unknown"}</span>
              <span>·</span>
              <span>on {f.page}</span>
              <span>·</span>
              <time dateTime={new Date(f.createdAt * 1000).toISOString()}>{new Date(f.createdAt * 1000).toLocaleString()}</time>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px]">{f.message}</p>
            {f.userAgent && <p className="mt-1.5 truncate text-[10px] text-muted-foreground/70" title={f.userAgent}>{f.userAgent}</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
