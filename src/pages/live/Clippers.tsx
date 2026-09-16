import { Download, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusPill } from "@/components/live/controls"
import { useClippers } from "@/hooks/use-live"
import { useNow } from "@/hooks/use-hotkey"
import { CLIPPERS_CSV_URL } from "@/lib/live"
import { ago, compactNumber, money } from "@/lib/live-format"

/** Per-clipper totals and the export a payout platform can take. */

const ROLE = {
  member: { label: "Clipper", tone: "blue" },
  admin: { label: "Admin", tone: "violet" },
  owner: { label: "Owner", tone: "violet" },
} as const

export default function Clippers({ onNavigate }: { onNavigate: (page: string) => void }) {
  const q = useClippers()
  const now = useNow(60_000)
  const rows = q.data?.clippers ?? []
  const owed = rows.reduce((sum, r) => sum + (r.earnedCents ?? 0), 0)

  return (
    <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <h1 className="text-xl font-bold tracking-tight">Clippers</h1>
          <p className="mt-1 text-[13px] text-slate-400">Totals per clipper. Estimated owed uses the campaign rate; your payout platform's count is final.</p>
        </div>
        <Button variant="outline" className="gap-1.5" onClick={() => onNavigate("campaign-setup")}>
          <UserPlus className="size-4" /> Invite
        </Button>
        <Button asChild className="gap-1.5">
          <a href={CLIPPERS_CSV_URL} download>
            <Download className="size-4" /> Export for payout
          </a>
        </Button>
      </div>

      {q.data && (
        <p className="text-xs text-slate-400">
          {q.data.ratePer1kCents == null
            ? "No pay rate set yet. Set one in Setup & rules to see what's owed."
            : `${money(q.data.ratePer1kCents)} per 1,000 views · ${money(owed)} owed so far${q.data.payoutBudgetCents != null ? ` of a ${money(q.data.payoutBudgetCents)} budget` : ""}`}
        </p>
      )}

      <section className="overflow-x-auto rounded-xl border border-border bg-card">
        {q.isPending ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : q.isError ? (
          <p className="p-6 text-sm text-red-400">{q.error.message}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-[13px] text-slate-500">Nobody here yet. Make invite links in Setup &amp; rules.</p>
        ) : (
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] text-slate-500">
                <th className="px-4 py-2.5 font-normal">Clipper</th>
                <th className="py-2.5 font-normal">Role</th>
                <th className="py-2.5 text-right font-normal">Claims</th>
                <th className="py-2.5 text-right font-normal">Posts</th>
                <th className="py-2.5 text-right font-normal">Views</th>
                <th className="py-2.5 text-right font-normal">Est. owed</th>
                <th className="px-4 py-2.5 text-right font-normal">Last active</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.userId} className="border-b border-[#151c2a] last:border-0">
                  <td className="px-4 py-2.5">
                    <div>{r.name || r.email}</div>
                    {r.name && <div className="text-[11px] text-slate-500">{r.email}</div>}
                  </td>
                  <td className="py-2.5"><StatusPill tone={ROLE[r.role].tone}>{ROLE[r.role].label}</StatusPill></td>
                  <td className="py-2.5 text-right font-mono text-slate-300">{r.claims}</td>
                  <td className="py-2.5 text-right font-mono text-slate-300">{r.posts}</td>
                  <td className="py-2.5 text-right font-mono">{compactNumber(r.views)}</td>
                  <td className="py-2.5 text-right font-mono text-emerald-400">{money(r.earnedCents)}</td>
                  <td className="px-4 py-2.5 text-right text-xs text-slate-400">{r.lastActive ? ago(r.lastActive, now) : "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
