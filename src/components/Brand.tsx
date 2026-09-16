import type * as React from "react"

import { cn } from "@/lib/utils"

/**
 * The Crewcut mark and wordmark.
 *
 * The mark is the cut C: one closed path on a 32 grid — an annulus sliced by a
 * single 45 degree line, so the flat edge runs on through the counter. It is
 * inlined rather than loaded from `public/crewcut-mark.svg` so it takes the
 * colour of the text around it; the file is the same path, for the favicon.
 *
 * One flat fill, never two. No outline, no glow, no drop shadow. It never sits
 * on a video frame or a status tint — put it on flat ink or flat chalk.
 */
export function Mark({ className, size = 18, ...rest }: React.ComponentProps<"svg"> & { size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      role="img"
      aria-label="Crewcut"
      className={cn("shrink-0", className)}
      {...rest}
    >
      <path
        fill="currentColor"
        d="M 12.787 29.112 A 13.5 13.5 0 1 1 29.112 12.787 L 24.359 17.54 A 8.5 8.5 0 1 0 17.54 24.359 Z"
      />
    </svg>
  )
}

/**
 * Mark then wordmark, vertically centred. The mark is 1.2x the wordmark size
 * and the gap is 0.55x it, so the lockup holds together at any size. The
 * wordmark is lowercase always; in running copy the product is Crewcut.
 */
export function Lockup({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center text-foreground", className)} style={{ gap: Math.round(size * 0.55) }}>
      <Mark size={Math.round(size * 1.2)} />
      <span
        className="font-display font-extrabold leading-none"
        style={{ fontSize: size, letterSpacing: "-0.03em" }}
      >
        crewcut
      </span>
    </span>
  )
}
