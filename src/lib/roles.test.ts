import { describe, expect, it } from "vitest"
import { canOpen, homePage, isAdmin } from "./roles"

describe("roles", () => {
  it("keeps clippers to the live room and their own posts", () => {
    for (const page of ["live-room", "my-posts"]) expect(canOpen(page, "member")).toBe(true)
    for (const page of ["campaign", "clippers", "campaign-setup", "live-tuning", "work", "settings"]) {
      expect(canOpen(page, "member")).toBe(false)
    }
  })

  it("lets admins and owners open everything", () => {
    for (const role of ["admin", "owner"] as const) {
      expect(isAdmin(role)).toBe(true)
      expect(canOpen("live-tuning", role)).toBe(true)
      expect(canOpen("live-room", role)).toBe(true)
    }
    expect(isAdmin(null)).toBe(false)
  })

  it("keeps settings to the owner", () => {
    expect(canOpen("settings", "owner")).toBe(true)
    expect(canOpen("settings", "admin")).toBe(false)
    expect(canOpen("campaign-setup", "admin")).toBe(true)
  })

  it("sends each role to its own home", () => {
    expect(homePage("member")).toBe("live-room")
    expect(homePage("owner")).toBe("campaign")
  })
})
