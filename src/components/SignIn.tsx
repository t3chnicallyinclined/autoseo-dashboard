import { useState } from "react"
import { Loader2, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { setToken } from "@/lib/auth"

/** What the server says about sign-in. Fetched before anything else loads. */
export interface AuthStatus {
  /** The server has a lock on it at all. */
  required: boolean
  /** It can be opened with a username and password (vs a pasted token). */
  login: boolean
}

export async function fetchAuthStatus(): Promise<AuthStatus | null> {
  try {
    const r = await fetch("/api/auth")
    if (!r.ok) return null
    return (await r.json()) as AuthStatus
  } catch {
    return null
  }
}

/**
 * Username and password, exchanged at `/api/login` for the session token the
 * rest of the app already sends. Used full-page on first visit and inside the
 * dialog when a session lapses.
 */
export function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!username.trim() || !password) {
      setError("Enter your username and password.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok || !data.token) {
        setError(data.error ?? "Couldn't sign in. Try again.")
        return
      }
      setToken(data.token)
      onSignedIn()
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="signin-username">Username</Label>
        <Input
          id="signin-username"
          value={username}
          onChange={e => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="signin-password">Password</Label>
        <Input
          id="signin-password"
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <Button type="submit" disabled={busy} className="w-full gap-2">
        {busy && <Loader2 className="size-4 animate-spin" />}
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  )
}

/** The whole page, shown instead of the app until the visitor signs in. */
export function SignInScreen({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <div className="min-h-svh flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <Lock className="size-5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Sign in</h1>
            <p className="text-xs text-muted-foreground">Use the username and password you were given.</p>
          </div>
        </div>
        <SignInForm onSignedIn={onSignedIn} />
      </div>
    </div>
  )
}
