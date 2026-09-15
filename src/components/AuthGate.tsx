import { useCallback, useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Lock, X as XIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AUTH_EVENT, getToken, setToken } from "@/lib/auth"
import { SignInForm, fetchAuthStatus } from "@/components/SignIn"

/**
 * Listens for the 'autoseo:auth-required' window event (fired by client.ts
 * on any 401) and opens a small dialog asking for the bearer token. After
 * the user submits, the token is persisted to localStorage + cookie and
 * react-query refetches happen automatically the next time a query is
 * triggered. We also explicitly invalidate the common keys so the user
 * sees their data immediately without navigating.
 *
 * No-op when DASHBOARD_TOKEN isn't set on the server (no 401 fires).
 */
export function AuthGate() {
  const [open, setOpen] = useState(false)
  const [token, setLocalToken] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const queryClient = useQueryClient()
  // A server with a username/password gets the same form as the sign-in
  // page; the token paste below is only for token-only installs.
  const [loginMode, setLoginMode] = useState(false)

  useEffect(() => {
    const handler = () => {
      // Don't re-open during a submit in flight — the spinner is the
      // current feedback.
      if (submitting) return
      setError(null)
      setLocalToken(getToken() ?? "")
      setOpen(true)
      void fetchAuthStatus().then(st => setLoginMode(!!st?.login))
    }
    window.addEventListener(AUTH_EVENT, handler)
    return () => window.removeEventListener(AUTH_EVENT, handler)
  }, [submitting])

  const submit = useCallback(async () => {
    const trimmed = token.trim()
    if (!trimmed) {
      setError("Token can't be empty.")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      // Probe a protected endpoint with the candidate token BEFORE
      // persisting it, so a bad paste doesn't leave a poisoned localStorage.
      const r = await fetch("/api/config", {
        headers: { Authorization: `Bearer ${trimmed}` },
      })
      if (r.status === 401) {
        setError("Server rejected this token.")
        return
      }
      if (!r.ok) {
        setError(`Server returned ${r.status}`)
        return
      }
      // Token validated — persist and refresh queries.
      setToken(trimmed)
      queryClient.invalidateQueries()
      setOpen(false)
    } catch {
      setError("Couldn't reach the server. Is it running?")
    } finally {
      setSubmitting(false)
    }
  }, [token, queryClient])

  if (loginMode) {
    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false) }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Sign in again</DialogTitle>
            <DialogDescription>Your session ended. Sign in to pick up where you left off.</DialogDescription>
          </DialogHeader>
          <SignInForm onSignedIn={() => { queryClient.invalidateQueries(); setOpen(false) }} />
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false) }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="size-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Lock className="size-4 text-primary" />
            </div>
            <DialogTitle>Dashboard token required</DialogTitle>
          </div>
          <DialogDescription className="pt-1">
            The autoseo server has <code className="text-xs px-1 py-0.5 rounded bg-accent/50">DASHBOARD_TOKEN</code> set.
            Paste the value to unlock the dashboard. The token is stored in this browser's
            local storage; clear it from Settings any time.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 pt-2">
          <Input
            type="password"
            value={token}
            onChange={(e) => setLocalToken(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submit() }}
            placeholder="Paste your token"
            className="font-mono text-sm"
            autoFocus
          />
          {error && (
            <p className="text-xs text-red-400 flex items-center gap-1">
              <XIcon className="size-3" /> {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button onClick={submit} disabled={submitting} className="w-full sm:w-auto">
            {submitting ? "Verifying…" : "Unlock"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
