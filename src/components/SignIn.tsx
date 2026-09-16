import { LogIn, LogOut, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { liveApi } from "@/lib/live"

/** What the server says about sign-in. Kept for Settings, which shows whether sign-in is managed. */
export interface AuthStatus {
  /** People sign in to use this server. */
  required: boolean
  /** Sign-in is handled by the identity provider (Google, Discord, TikTok, email). */
  login: boolean
}

export async function fetchAuthStatus(): Promise<AuthStatus | null> {
  try {
    const a = await liveApi.account()
    const required = a.mode === "required"
    return { required, login: required }
  } catch {
    return null
  }
}

/** Where to send someone to sign in, coming back to `next` afterwards. */
export function signInUrl(next?: string): string {
  const back = next ?? (typeof window !== "undefined" ? window.location.pathname + window.location.search : "/")
  return `/api/auth/login?next=${encodeURIComponent(back)}`
}

export async function signOut(): Promise<void> {
  try {
    const r = await liveApi.logout()
    if (r?.logoutUrl) {
      window.location.assign(r.logoutUrl)
      return
    }
  } catch {
    // Signing out locally still happened or the session was already gone.
  }
  window.location.assign("/")
}

function Card({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-4">
      <div className="card-top-border relative w-full max-w-sm space-y-5 rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-primary/10">{icon}</div>
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Shown instead of the app until the visitor signs in. */
export function SignInScreen() {
  return (
    <Card icon={<LogIn className="size-5 text-primary" />} title="Sign in">
      <p className="text-sm text-muted-foreground">Use Google, Discord, TikTok or your email.</p>
      <Button className="w-full" onClick={() => window.location.assign(signInUrl())}>Continue</Button>
    </Card>
  )
}

/** Signed in, but nobody has added this person to a campaign yet. */
export function NoWorkspaceScreen({ email }: { email?: string | null }) {
  return (
    <Card icon={<Users className="size-5 text-primary" />} title="Almost there">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {email ? <>You're signed in as <span className="text-foreground">{email}</span>, but </> : "You're signed in, but "}
        you aren't part of a campaign yet. Ask the campaign admin for an invite link and open it in this browser.
      </p>
      <Button variant="outline" className="w-full gap-2" onClick={() => void signOut()}>
        <LogOut className="size-4" /> Sign out
      </Button>
    </Card>
  )
}
