import { LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Lockup, Mark } from "@/components/Brand"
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

/**
 * The page behind both screens below: ink, the wordmark, one card.
 *
 * The mark is repeated huge and flat behind the card, one surface step up from
 * the page — a shape, not a glow. It bleeds off the bottom left and is hidden
 * on a narrow screen so it never sits under the card.
 */
function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-background p-4">
      <Mark
        size={560}
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -left-40 hidden text-card min-[700px]:block"
      />
      <div className="relative w-full max-w-[380px]">
        <Lockup size={19} className="mb-7 justify-center" />
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
          <h1 className="font-display text-[32px] font-bold leading-9 tracking-[-0.02em]">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Shown instead of the app until the visitor signs in. */
export function SignInScreen() {
  return (
    <Shell title="Sign in">
      <p className="text-[13.5px] leading-5 text-muted-foreground">
        Clip moments from live streams and podcasts with your crew.
      </p>
      <Button size="lg" className="w-full" onClick={() => window.location.assign(signInUrl())}>Continue</Button>
    </Shell>
  )
}

/** Signed in, but nobody has added this person to a campaign yet. */
export function NoWorkspaceScreen({ email }: { email?: string | null }) {
  return (
    <Shell title="Almost there">
      <p className="text-[13.5px] leading-5 text-muted-foreground">
        {email ? <>You're signed in as <span className="text-foreground">{email}</span>, but </> : "You're signed in, but "}
        you aren't part of a campaign yet. Ask the campaign admin for an invite link and open it in this browser.
      </p>
      <Button variant="outline" size="lg" className="w-full gap-2" onClick={() => void signOut()}>
        <LogOut className="size-4" /> Sign out
      </Button>
    </Shell>
  )
}
