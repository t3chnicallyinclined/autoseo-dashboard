import type { ComponentType } from "react"
import {
  ChartLine, ClipboardList, Compass, DollarSign, Film, MessageSquareText, Radio,
  Settings, Users, Workflow,
} from "lucide-react"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup,
  SidebarGroupLabel, SidebarGroupContent, SidebarMenu,
  SidebarMenuItem, SidebarMenuButton, SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { Mark } from "@/components/Brand"
import { useCostData } from "@/api/hooks"
import { useWS } from "@/contexts/WebSocketContext"
import { visibleNavItems } from "@/lib/beta"
import { canOpen } from "@/lib/roles"
import type { AccountStatus, Role } from "@/lib/live"

interface NavItem {
  label: string
  icon: ComponentType<{ className?: string }>
  page: string
}

interface NavSection {
  title: string
  items: NavItem[]
}

const SECTIONS: NavSection[] = [
  {
    // Point it at something, clips come out. Everything here serves that one
    // sentence, which is why there are five rows and not twelve.
    title: "Crewcut",
    items: [
      { label: "Clips", icon: Film, page: "clips" },
      { label: "Copy & post", icon: ClipboardList, page: "copy-desk" },
      { label: "Sources", icon: Radio, page: "sources" },
      { label: "Rules", icon: Compass, page: "rules" },
      { label: "Settings", icon: Settings, page: "settings" },
    ],
  },
  {
    // Off until the crew release. Listed so the nav is one edit when it lands.
    title: "Crew",
    items: [
      { label: "Live room", icon: Radio, page: "live-room" },
      { label: "My posts", icon: ChartLine, page: "my-posts" },
      { label: "Campaign", icon: Radio, page: "campaign" },
      { label: "Clippers", icon: Users, page: "clippers" },
      { label: "Work", icon: Workflow, page: "work" },
      { label: "Brief", icon: Compass, page: "brief" },
      { label: "Prompts", icon: MessageSquareText, page: "prompts" },
    ],
  },
]

/** The sections this person sees, with hidden and forbidden pages dropped. */
export function navSections(role: Role | null | undefined, platformAdmin = false): NavSection[] {
  return SECTIONS
    .map(section => ({ ...section, items: visibleNavItems(section.items).filter(i => canOpen(i.page, role, platformAdmin)) }))
    .filter(section => section.items.length > 0)
}

export function navItems(role: Role | null | undefined, platformAdmin = false): NavItem[] {
  return navSections(role, platformAdmin).flatMap(s => s.items)
}

// Where the badge means something: the live section sits on Clips. Sources
// says the same thing in a sentence, so it does not need the badge too.
const LIVE_PAGES = new Set(["clips", "campaign", "live-room"])

interface AppSidebarProps {
  currentPage: string
  onNavigate: (page: string) => void
  account: AccountStatus
  live: boolean
}

/** This month's AI spend, for the people who pay it. */
function CostMeter({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { data: costData } = useCostData()
  const total = costData?.total ?? 0
  // No invented default: a meter that shows "$50 budget" when none is set
  // tells the operator they have a safety net they do not have.
  const budget = costData?.budget ?? null
  const dailyBurn = costData?.dailyBurn ?? 0
  const budgetPct = budget ? (total / budget) * 100 : 0
  const costColor = budgetPct > 90 ? "text-red-400" : budgetPct > 75 ? "text-amber-400" : "text-emerald-400"

  return (
    <>
      <div
        className="cursor-pointer rounded-[10px] bg-raised p-2.5 transition-colors hover:bg-accent group-data-[collapsible=icon]:hidden"
        onClick={() => onNavigate("settings")}
      >
        <div className="flex items-center gap-2 mb-1.5">
          <DollarSign className="size-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">AI spend this month</span>
          <span className={`ml-auto text-xs font-semibold tabular-nums ${costColor}`}>
            ${total.toFixed(2)}
          </span>
        </div>
        {budget !== null && (
          <div className="h-1 bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${budgetPct > 90 ? "bg-red-500" : budgetPct > 75 ? "bg-amber-500" : "bg-emerald-500"}`}
              style={{ width: `${Math.min(budgetPct, 100)}%` }}
            />
          </div>
        )}
        <div className="flex justify-between mt-1">
          <span className="text-xs text-muted-foreground/60">${dailyBurn.toFixed(2)}/day avg</span>
          <span className="text-xs text-muted-foreground/60">
            {budget !== null ? `$${budget.toFixed(0)} budget` : "no budget set"}
          </span>
        </div>
      </div>
      <div className="hidden group-data-[collapsible=icon]:flex justify-center">
        <DollarSign className={`size-4 ${costColor}`} />
      </div>
    </>
  )
}

export function AppSidebar({ currentPage, onNavigate, account, live }: AppSidebarProps) {
  const { connectionStatus } = useWS()
  const role = account.role ?? null
  const workspace = account.workspaces?.find(w => w.workspaceId === account.currentWorkspaceId)
  const connected = connectionStatus === "connected"
  const platformAdmin = !!account.platformAdmin
  const sections = navSections(role, platformAdmin)

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarHeader className="p-4 border-b border-border">
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <Mark size={18} className="text-foreground group-data-[collapsible=icon]:mx-auto" />
          <div className="flex min-w-0 flex-col gap-0.5 group-data-[collapsible=icon]:hidden">
            <span className="font-display text-[15px] font-extrabold leading-none tracking-[-0.03em] text-foreground">crewcut</span>
            <span className="truncate text-[11.5px] text-muted-foreground">{workspace?.workspaceName ?? "Campaign"}</span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="py-2">
        {sections.map(section => (
          <SidebarGroup key={section.title}>
            {/* One section needs no heading: the wordmark two rows up already
                says Crewcut, and a lone label over five rows is furniture. */}
            {sections.length > 1 && (
              <SidebarGroupLabel className="px-2 py-1 text-[10.5px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-text-3">
                {section.title}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map(item => (
                  <SidebarMenuItem key={item.page}>
                    <SidebarMenuButton
                      isActive={currentPage === item.page}
                      onClick={() => onNavigate(item.page)}
                      tooltip={item.label}
                      className="cursor-pointer"
                    >
                      <item.icon className="size-4" />
                      <span>{item.label}</span>
                      {live && LIVE_PAGES.has(item.page) && (
                        <span className="ml-auto text-[10.5px] font-semibold text-red-500 group-data-[collapsible=icon]:hidden">LIVE</span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-3 border-t border-border space-y-2">
        {/* Spend summed across every campaign on the install: the operator's to see. */}
        {platformAdmin && <CostMeter onNavigate={onNavigate} />}
        <div className="flex items-center gap-1.5 px-1 group-data-[collapsible=icon]:justify-center" title={connected ? "Live updates connected" : "Reconnecting for live updates"}>
          <span className={`size-2 rounded-full inline-block ${connected ? "bg-emerald-500" : "bg-amber-500 status-pulse"}`} />
          <span className="text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            {connected ? "Live updates on" : "Reconnecting…"}
          </span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
