import { describe, expect, it } from "vitest"
import {
  ago, centsToDollars, compactNumber, countdown, dollarsToCents, expectedPerHour, initials,
  lengthCheck, minScoreFor, momentChip, money, platformLimit, streamClock,
} from "./live-format"
import { agentSignals } from "./live-format"
import type { CampaignSettings } from "./live"

describe("clocks and amounts", () => {
  it("formats stream time and countdowns", () => {
    expect(streamClock(0)).toBe("0:00:00")
    expect(streamClock(8_047_900)).toBe("2:14:07")
    expect(streamClock(-5)).toBe("0:00:00")
    expect(countdown(1199)).toBe("19:59")
    expect(countdown(-3)).toBe("0:00")
  })

  it("says how long ago in plain words", () => {
    const now = 1_000_000_000
    expect(ago(now / 1000 - 10, now)).toBe("just now")
    expect(ago(now / 1000 - 300, now)).toBe("5 min ago")
    expect(ago(now / 1000 - 7200, now)).toBe("2 h ago")
    expect(ago(now / 1000 - 86_400, now)).toBe("yesterday")
    expect(ago(now / 1000 - 3 * 86_400, now)).toBe("3 days ago")
  })

  it("formats views and money", () => {
    expect(compactNumber(999)).toBe("999")
    expect(compactNumber(49_400)).toBe("49.4K")
    expect(compactNumber(2_300_000)).toBe("2.3M")
    expect(money(null)).toBe("—")
    expect(money(123_456)).toBe("$1,234.56")
  })

  it("reads dollar amounts people type", () => {
    expect(dollarsToCents("$3.00")).toBe(300)
    expect(dollarsToCents(" 1,250 ")).toBe(125_000)
    expect(dollarsToCents("")).toBeNull()
    expect(dollarsToCents("three")).toBeUndefined()
    expect(dollarsToCents("-2")).toBeUndefined()
    expect(centsToDollars(250)).toBe("2.50")
    expect(centsToDollars(null)).toBe("")
  })

  it("makes initials from a name or an email", () => {
    expect(initials("Sam Rivera")).toBe("SR")
    expect(initials("clipper.two@example.com")).toBe("CT")
    expect(initials("")).toBe("?")
  })
})

describe("moment chips", () => {
  const base = { myClaimId: null, myClaimPosted: false, myClaimExpiresAt: null, openSlots: 2, slots: 2 }

  it("shows open spots, taken, yours with time left, and posted", () => {
    expect(momentChip(base, 100)).toEqual({ label: "Open · 2 of 2 spots left", tone: "blue" })
    expect(momentChip({ ...base, slots: 1, openSlots: 1 }, 100).label).toBe("Open · 1 of 1 spot left")
    expect(momentChip({ ...base, openSlots: 0 }, 100)).toEqual({ label: "Taken", tone: "grey" })
    expect(momentChip({ ...base, myClaimId: "c", myClaimExpiresAt: 700 }, 100)).toEqual({ label: "Yours · 10:00 left", tone: "green" })
    expect(momentChip({ ...base, myClaimId: "c", myClaimExpiresAt: 50 }, 100).tone).toBe("amber")
    expect(momentChip({ ...base, myClaimId: "c", myClaimPosted: true }, 100).label).toBe("Posted · tracking views")
  })
})

describe("agent signals panel", () => {
  it("shows what youtube cannot give and what needs a key", () => {
    const off = agentSignals("youtube", false)
    expect(off.filter(s => s.on).map(s => s.label)).toEqual(["Loud moments and laughter", "Matches the Brief"])
    expect(off.find(s => s.label.startsWith("Chat"))?.note).toMatch(/API key/)
    expect(agentSignals("youtube", true).filter(s => s.on)).toHaveLength(4)
    expect(agentSignals("twitch", false).every(s => s.on)).toBe(true)
  })
})

describe("campaign checks", () => {
  it("checks a cut against the campaign length with the server's slack", () => {
    expect(lengthCheck(30_000, 15, 45)).toEqual({ secs: 30, ok: true, note: "fits the campaign" })
    expect(lengthCheck(45_400, 15, 45).ok).toBe(true)
    expect(lengthCheck(46_000, 15, 45)).toEqual({ secs: 46, ok: false, note: "outside the campaign's 15–45s" })
  })

  it("matches the server's platform limits and score thresholds", () => {
    expect(platformLimit("x")).toBe(280)
    expect(platformLimit("tiktok")).toBe(2200)
    expect([1, 2, 3, 4, 5].map(minScoreFor)).toEqual([45, 55, 65, 75, 85])
  })

  it("never expects more moments than the hourly cap", () => {
    const tuning = {
      momentTypes: { reactions: "boost", fails: "normal", takes: "normal", bets: "normal", emotional: "normal", chat: "normal", gameplay: "off", funny: "normal" },
      alwaysCatch: [], examples: [], sensitivity: 1, capPerHour: 5,
      signals: {} as CampaignSettings["tuning"]["signals"], trends: { twitchCategory: true, redditNews: false }, autoStart: true,
    } satisfies CampaignSettings["tuning"]
    expect(expectedPerHour(tuning)).toBe(5)
    expect(expectedPerHour({ ...tuning, sensitivity: 5, capPerHour: 60 })).toBe(3)
  })
})
