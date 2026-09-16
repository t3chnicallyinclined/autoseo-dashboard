import { useEffect, useRef, useState } from "react"

/** Whether a key press is someone typing into a field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== "string") return false
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
}

/**
 * A keyboard shortcut. `key` is a `KeyboardEvent.key` value, lower-cased
 * (`"c"`, `"enter"`, `"escape"`, `" "`), optionally prefixed with `ctrl+`
 * (Cmd on a Mac). Plain keys are ignored while typing in a field; Escape and
 * `ctrl+` shortcuts still work there.
 */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, enabled = true) {
  const ref = useRef(handler)
  ref.current = handler

  useEffect(() => {
    if (!enabled) return
    const want = key.toLowerCase()
    const needsCtrl = want.startsWith("ctrl+")
    const k = needsCtrl ? want.slice(5) : want
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== k) return
      if (needsCtrl !== (e.ctrlKey || e.metaKey) || e.altKey) return
      if (!needsCtrl && k !== "escape" && isTypingTarget(e.target)) return
      e.preventDefault()
      ref.current(e)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [key, enabled])
}

/** The current time, updated every `intervalMs`. For countdowns and "3 min ago". */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
