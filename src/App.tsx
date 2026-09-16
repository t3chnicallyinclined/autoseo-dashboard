import { useEffect, useState, type ReactNode } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import Brief from "@/pages/Brief"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/AppSidebar"
import { TopBar } from "@/components/layout/TopBar"
import { MobileBottomNav } from "@/components/layout/MobileBottomNav"
import { CommandPalette } from "@/components/CommandPalette"
import { useIsMobile } from "@/hooks/use-mobile"
import { WebSocketProvider } from "@/contexts/WebSocketContext"
import { Toaster } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { AuthGate } from "@/components/AuthGate"
import { NoWorkspaceScreen, SignInScreen } from "@/components/SignIn"
import SetupWizard from "@/pages/SetupWizard"
import { isSetupNeeded, saveConfig } from "@/hooks/use-config"
import { useAccount, useLiveStatus } from "@/hooks/use-live"
import { withAuthHeaders } from "@/lib/auth"
import { canOpen, homePage, isAdmin } from "@/lib/roles"
import { cn } from "@/lib/utils"
import type { AccountStatus } from "@/lib/live"
import Dashboard from "@/pages/Dashboard"
import Pipeline from "@/pages/Pipeline"
import Jobs from "@/pages/Jobs"
import Clips from "@/pages/Clips"
import Library from "@/pages/Library"
import Platforms from "@/pages/Platforms"
import SocialCopy from "@/pages/SocialCopy"
import Schedule from "@/pages/Schedule"
import Analytics from "@/pages/Analytics"
import Trends from "@/pages/Trends"
import Ranker from "@/pages/Ranker"
import Shows from "@/pages/Shows"
import Agents from "@/pages/Agents"
import Prompts from "@/pages/Prompts"
import Settings from "@/pages/Settings"
import CopyDesk from "@/pages/CopyDesk"
import Work from "@/pages/Work"
import LiveRoom from "@/pages/live/LiveRoom"
import MyPosts from "@/pages/live/MyPosts"
import CampaignHome from "@/pages/live/CampaignHome"
import Clippers from "@/pages/live/Clippers"
import CampaignSetup from "@/pages/live/CampaignSetup"
import LiveTuning from "@/pages/live/LiveTuning"
import InviteAccept from "@/pages/InviteAccept"

type Page =
  | "live-room" | "my-posts"
  | "campaign" | "clippers" | "campaign-setup" | "live-tuning"
  | "dashboard" | "pipeline"
  | "work" | "jobs" | "clips" | "copy-desk" | "library"
  | "platforms" | "social-copy" | "schedule"
  | "analytics" | "trends" | "ranker"
  | "shows" | "agents" | "prompts" | "brief" | "settings"

/** Pages that lay out their own full-height columns. */
const FULL_BLEED = new Set<Page>(["live-room", "campaign"])

function PageContent({ page, onNavigate, focusJobId, twitchOutcome }: {
  page: Page
  onNavigate: (p: Page, jobId?: string) => void
  focusJobId: string | null
  twitchOutcome: string | null
}) {
  const go = (p: string) => onNavigate(p as Page)
  switch (page) {
    case "live-room": return <LiveRoom />
    case "my-posts": return <MyPosts onNavigate={go} />
    case "campaign": return <CampaignHome onNavigate={go} />
    case "clippers": return <Clippers onNavigate={go} />
    case "campaign-setup": return <CampaignSetup twitchOutcome={twitchOutcome} onNavigate={go} />
    case "live-tuning": return <LiveTuning onNavigate={go} />
    case "dashboard": return <Dashboard onNavigate={go} />
    case "pipeline": return <Pipeline />
    case "work": return <Work onNavigate={(p, jobId) => onNavigate(p as Page, jobId)} />
    case "jobs": return <Jobs />
    case "clips": return <Clips focusJobId={focusJobId} />
    case "copy-desk": return <CopyDesk />
    case "library": return <Library />
    case "platforms": return <Platforms />
    case "social-copy": return <SocialCopy />
    case "schedule": return <Schedule />
    case "analytics": return <Analytics />
    case "trends": return <Trends />
    case "ranker": return <Ranker />
    case "shows": return <Shows />
    case "agents": return <Agents />
    case "brief": return <Brief />
    case "prompts": return <Prompts />
    case "settings": return <Settings />
    default: return <LiveRoom />
  }
}

/** Where the address bar pointed when the app opened. The app switches pages with state, not a router. */
interface Route {
  invite: string | null
  page: Page | null
  /** The outcome the Twitch connect callback reports, e.g. `connected`. */
  twitch: string | null
  /** The outcome of opening the one-time owner claim link. */
  claim: string | null
}

function readRoute(): Route {
  const { pathname, search } = window.location
  const claim = new URLSearchParams(search).get("claim")
  const invite = pathname.match(/^\/invite\/([^/]+)\/?$/)
  if (invite) return { invite: decodeURIComponent(invite[1]), page: null, twitch: null, claim: null }
  if (pathname.replace(/\/$/, "") === "/campaign/setup") {
    return { invite: null, page: "campaign-setup", twitch: new URLSearchParams(search).get("twitch"), claim }
  }
  return { invite: null, page: null, twitch: null, claim }
}

export function App() {
  const [route] = useState(readRoute)
  if (route.invite) return <InviteAccept token={route.invite} />
  return <Shell route={route} />
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-svh items-center justify-center bg-background p-4">{children}</div>
}

/** Sign-in and campaign membership come before anything else. */
function Shell({ route }: { route: Route }) {
  const account = useAccount()

  if (account.isPending) {
    return <Centered><Loader2 className="size-5 animate-spin text-muted-foreground" /></Centered>
  }
  if (account.isError || !account.data) {
    return (
      <Centered>
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted-foreground">Couldn't reach the server.</p>
          <Button variant="outline" onClick={() => void account.refetch()}>Try again</Button>
        </div>
      </Centered>
    )
  }
  const a = account.data
  if (a.mode === "required" && !a.signedIn) return <SignInScreen />
  if (!a.currentWorkspaceId) return <NoWorkspaceScreen email={a.user?.email} />
  return <Workspace account={a} route={route} />
}

function Workspace({ account, route }: { account: AccountStatus; route: Route }) {
  const role = account.role ?? "member"
  const admin = isAdmin(role)
  const [currentPage, setCurrentPage] = useState<Page>(() =>
    route.page && canOpen(route.page, role) ? route.page : (homePage(role) as Page),
  )
  const [commandOpen, setCommandOpen] = useState(false)
  const isMobile = useIsMobile()
  const status = useLiveStatus()
  const live = !!status.data?.running

  // Arriving from the Twitch callback or the claim link leaves the outcome in
  // the address bar; a refresh should not replay it.
  useEffect(() => {
    if (route.claim === "ok") toast.success("This campaign is yours. You're the owner.")
    else if (route.claim === "taken") toast.error("Someone already owns this campaign.")
    else if (route.claim === "invalid") toast.error("That setup link has been used or has expired.")
    if (window.location.pathname !== "/" || window.location.search) window.history.replaceState(null, "", "/")
  }, [route.claim])

  // The setup wizard is for whoever runs the install. Clippers never see it.
  // `null` = still resolving. localStorage is a fast path for people who
  // finished the wizard; otherwise ask the server whether `.env` already has
  // the credentials before showing it.
  const [showWizard, setShowWizard] = useState<boolean | null>(() =>
    !admin ? false : isSetupNeeded() ? null : false,
  )

  useEffect(() => {
    if (showWizard !== null) return
    let cancelled = false
    fetch("/api/config", withAuthHeaders())
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled) return
        if (!data) {
          // Unreachable or refused. Don't trap anyone in the wizard; Settings
          // is still there.
          setShowWizard(false)
          return
        }
        const needs = !!data.needs_setup
        setShowWizard(needs)
        if (!needs) {
          saveConfig({
            openaiApiKey: "configured",
            ffmpegDetected: true,
            setupCompleted: true,
          })
        }
      })
      .catch(() => { if (!cancelled) setShowWizard(false) })
    return () => { cancelled = true }
  }, [showWizard])

  // A second argument rather than a route param: this app switches pages
  // with component state, not a router, so "go to Clips showing job X" has
  // nowhere else to live. Cleared on every plain navigation so the filter
  // cannot outlive the click that set it.
  const [focusJobId, setFocusJobId] = useState<string | null>(null)
  const navigate = (page: Page, jobId?: string) => {
    if (!canOpen(page, role)) return
    setFocusJobId(jobId ?? null)
    setCurrentPage(page)
  }

  if (showWizard === null) return null

  if (showWizard) {
    return (
      <>
        <SetupWizard onComplete={() => {
          setShowWizard(false)
          setCurrentPage("campaign-setup")
        }} />
        <AuthGate />
      </>
    )
  }

  return (
    <WebSocketProvider>
      <AuthGate />
      <SidebarProvider defaultOpen={!isMobile}>
        <div className="flex min-h-svh w-full bg-background">
          {!isMobile && (
            <AppSidebar currentPage={currentPage} onNavigate={p => navigate(p as Page)} account={account} live={live} />
          )}
          <SidebarInset className="flex flex-col flex-1 overflow-hidden">
            <TopBar currentPage={currentPage} onOpenSearch={() => setCommandOpen(true)} account={account} />
            <main className={cn("flex-1 overflow-y-auto", !FULL_BLEED.has(currentPage) && "p-4 md:p-6", isMobile && "pb-20")}>
              <PageContent page={currentPage} onNavigate={navigate} focusJobId={focusJobId} twitchOutcome={route.twitch} />
            </main>
          </SidebarInset>
        </div>
        {isMobile && (
          <MobileBottomNav currentPage={currentPage} onNavigate={p => navigate(p as Page)} role={role} />
        )}
        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          onNavigate={p => navigate(p as Page)}
          role={role}
        />
      </SidebarProvider>
      <Toaster position="bottom-right" richColors />
    </WebSocketProvider>
  )
}

export default App
