import { useEffect, useState } from "react"
import Brief from "@/pages/Brief"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/AppSidebar"
import { TopBar } from "@/components/layout/TopBar"
import { MobileBottomNav } from "@/components/layout/MobileBottomNav"
import { CommandPalette } from "@/components/CommandPalette"
import { useIsMobile } from "@/hooks/use-mobile"
import { WebSocketProvider } from "@/contexts/WebSocketContext"
import { Toaster } from "@/components/ui/sonner"
import { AuthGate } from "@/components/AuthGate"
import { SignInScreen, fetchAuthStatus } from "@/components/SignIn"
import SetupWizard from "@/pages/SetupWizard"
import { isSetupNeeded, saveConfig } from "@/hooks/use-config"
import { withAuthHeaders } from "@/lib/auth"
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

type Page =
  | "dashboard" | "pipeline"
  | "work" | "jobs" | "clips" | "copy-desk" | "library"
  | "platforms" | "social-copy" | "schedule"
  | "analytics" | "trends" | "ranker"
  | "shows" | "agents" | "prompts" | "brief" | "settings"

function PageContent({ page, onNavigate, focusJobId }: {
  page: Page
  onNavigate: (p: Page, jobId?: string) => void
  focusJobId: string | null
}) {
  switch (page) {
    case "dashboard": return <Dashboard onNavigate={p => onNavigate(p as Page)} />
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
    default: return <Dashboard onNavigate={p => onNavigate(p as Page)} />
  }
}

export function App() {
  const [currentPage, setCurrentPage] = useState<Page>("work")
  const [commandOpen, setCommandOpen] = useState(false)
  const isMobile = useIsMobile()
  // `null` = still resolving. We start with localStorage as a fast path so
  // users who completed the wizard get an instant load; if localStorage is
  // empty we hit the backend's /api/config to see whether `.env` already
  // has the credentials (power-user path) before falling back to the wizard.
  const [showWizard, setShowWizard] = useState<boolean | null>(() =>
    isSetupNeeded() ? null : false,
  )

  // Sign-in comes before everything, including the wizard probe below: that
  // probe reads /api/config, which a locked server refuses until signed in.
  // Servers with no lock, or a token-only lock, skip straight through (the
  // latter still get the AuthGate dialog on their first 401).
  const [auth, setAuth] = useState<"checking" | "signin" | "ok">("checking")
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const status = await fetchAuthStatus()
      if (cancelled) return
      if (!status?.required || !status.login) { setAuth("ok"); return }
      const r = await fetch("/api/config", withAuthHeaders()).catch(() => null)
      if (cancelled) return
      setAuth(r?.status === 401 ? "signin" : "ok")
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (auth !== "ok") return
    if (showWizard !== null) return
    let cancelled = false
    fetch("/api/config", withAuthHeaders())
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled) return
        if (!data) {
          // Backend unreachable or 401. Don't trap the user in the wizard
          // — AuthGate or a manual restart will resolve it; assume the
          // configured path. Users hitting a truly-blank backend can
          // navigate to Settings.
          setShowWizard(false)
          return
        }
        const needs = !!data.needs_setup
        setShowWizard(needs)
        // Remember the answer locally so future page loads are instant.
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
  }, [showWizard, auth])

  // A second argument rather than a route param: this app switches pages
  // with component state, not a router, so "go to Clips showing job X" has
  // nowhere else to live. Cleared on every plain navigation so the filter
  // cannot outlive the click that set it.
  const [focusJobId, setFocusJobId] = useState<string | null>(null)
  const navigate = (page: Page, jobId?: string) => {
    setFocusJobId(jobId ?? null)
    setCurrentPage(page)
  }

  if (auth === "checking") return null
  if (auth === "signin") return <SignInScreen onSignedIn={() => setAuth("ok")} />

  // Still resolving — render nothing until we know whether to show the
  // wizard. Avoids the wizard flashing for a frame before the backend
  // probe lands.
  if (showWizard === null) return null

  if (showWizard) {
    return (
      <>
        <SetupWizard onComplete={() => {
          setShowWizard(false)
          setCurrentPage("pipeline")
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
            <AppSidebar currentPage={currentPage} onNavigate={p => navigate(p as Page)} />
          )}
          <SidebarInset className="flex flex-col flex-1 overflow-hidden">
            <TopBar currentPage={currentPage} onOpenSearch={() => setCommandOpen(true)} />
            <main className={`flex-1 overflow-y-auto p-4 md:p-6 ${isMobile ? "pb-20" : ""}`}>
              <PageContent page={currentPage} onNavigate={navigate} focusJobId={focusJobId} />
            </main>
          </SidebarInset>
        </div>
        {isMobile && (
          <MobileBottomNav currentPage={currentPage} onNavigate={p => navigate(p as Page)} />
        )}
        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          onNavigate={p => navigate(p as Page)}
        />
      </SidebarProvider>
      <Toaster position="bottom-right" richColors />
    </WebSocketProvider>
  )
}

export default App
