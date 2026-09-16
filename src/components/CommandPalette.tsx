import { useEffect } from "react"
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList,
} from "@/components/ui/command"
import { navItems } from "@/components/layout/AppSidebar"
import type { Role } from "@/lib/live"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: string) => void
  role: Role | null | undefined
  platformAdmin?: boolean
}

/** Jump to any page this person can open. Same list as the sidebar. */
export function CommandPalette({ open, onOpenChange, onNavigate, role, platformAdmin = false }: CommandPaletteProps) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [open, onOpenChange])

  const pages = navItems(role, platformAdmin)

  const handleSelect = (page: string) => {
    onNavigate(page)
    onOpenChange(false)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Go to" description="Search pages">
      <CommandInput placeholder="Go to a page…" className="text-sm" />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Pages">
          {pages.map(p => (
            <CommandItem
              key={p.page}
              value={p.label}
              onSelect={() => handleSelect(p.page)}
              className="gap-2 text-sm cursor-pointer"
            >
              <p.icon className="size-4 text-muted-foreground" />
              {p.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
