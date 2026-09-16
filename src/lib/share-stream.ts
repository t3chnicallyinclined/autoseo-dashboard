/**
 * Sending a live stream to Crewcut from this browser.
 *
 * Why it works this way. The server's address is refused by YouTube ("confirm
 * you're not a bot"), so it cannot pull the stream itself. Nor can this page
 * fetch it on the server's behalf: YouTube's media hosts send no CORS headers,
 * so the browser blocks reading those bytes from our origin. That is a rule,
 * not a setting.
 *
 * What a browser *can* do is hand over a tab the person has explicitly chosen.
 * `getDisplayMedia` captures it — picture and sound — on their connection and
 * their address, which is the one path YouTube does not refuse. The encoded
 * chunks go up a WebSocket into ffmpeg's stdin, and from there the pipeline is
 * the ordinary one: six-second segments, a 16 kHz tap, transcription, the
 * agent.
 *
 * The costs, stated where they are easy to find:
 *  - The tab must stay open and shared. Close it and the recording stops.
 *  - It is an upload. A 720p share is a few Mbit/s *out* of this machine, and
 *    home connections have far less upstream than downstream.
 *  - The picture is what the tab renders, not the source. Good enough for a
 *    9:16 clip, not a master.
 *  - Chrome or Edge. Firefox cannot reliably capture tab audio and Safari
 *    cannot at all, so this refuses rather than recording a silent stream the
 *    agent would have nothing to listen to.
 */

/** Preferred first: H.264 is copied straight into the segments. VP8/VP9 costs
 *  the server a core to re-encode for as long as the stream runs. */
const MIME_PREFERENCE = [
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  "video/mp4",
  'video/webm;codecs="h264,opus"',
  'video/webm;codecs="vp9,opus"',
  'video/webm;codecs="vp8,opus"',
  "video/webm",
]

export function pickMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null
  return MIME_PREFERENCE.find(m => MediaRecorder.isTypeSupported(m)) ?? null
}

/** Whether this browser can do it at all, and a sentence saying why not. */
export function shareSupport(): { ok: boolean; reason: string } {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
    return { ok: false, reason: "This browser can't share a tab. Use Chrome or Edge." }
  }
  if (!pickMime()) {
    return { ok: false, reason: "This browser can't record a shared tab. Use Chrome or Edge." }
  }
  return { ok: true, reason: "" }
}

export interface ShareHandle {
  stop: () => void
}

export interface ShareCallbacks {
  /** The server accepted the stream and is recording. */
  onLive: (info: { sessionId: string; transcoding: boolean }) => void
  /** Total bytes sent so far, for an honest upload readout. */
  onProgress: (bytesSent: number) => void
  /** Ended, for any reason. `reason` is empty when the person stopped it. */
  onEnd: (reason: string) => void
}

/**
 * Ask for a tab, then stream it until something stops it.
 *
 * Resolves once the capture has started and the socket is open; rejects if the
 * person cancels the picker, the browser cannot do it, or the server refuses.
 */
export async function shareStream(title: string, cb: ShareCallbacks): Promise<ShareHandle> {
  const support = shareSupport()
  if (!support.ok) throw new Error(support.reason)

  const mime = pickMime() as string
  // `audio: true` is the whole point — a silent capture gives the agent
  // nothing to transcribe, and transcription is how it finds anything.
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })

  if (stream.getAudioTracks().length === 0) {
    stream.getTracks().forEach(t => t.stop())
    throw new Error("That share had no sound. Pick the tab again and turn on “Also share tab audio”.")
  }

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:"
  const socket = new WebSocket(`${proto}//${window.location.host}/ws/ingest`)
  socket.binaryType = "arraybuffer"

  let recorder: MediaRecorder | null = null
  let sent = 0
  let finished = false

  const finish = (reason: string) => {
    if (finished) return
    finished = true
    try { recorder?.state !== "inactive" && recorder?.stop() } catch { /* already gone */ }
    stream.getTracks().forEach(t => t.stop())
    try { socket.close() } catch { /* already closed */ }
    cb.onEnd(reason)
  }

  // The person pressing the browser's own "Stop sharing" is the most likely
  // way this ends, and it arrives as the track ending.
  stream.getVideoTracks()[0]?.addEventListener("ended", () => finish(""))

  return await new Promise<ShareHandle>((resolve, reject) => {
    socket.addEventListener("error", () => {
      if (!finished) reject(new Error("Couldn't reach the server to send the stream."))
      finish("The connection to the server dropped.")
    })

    socket.addEventListener("close", () => finish(finished ? "" : "The connection to the server closed."))

    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ title, mime }))
    })

    socket.addEventListener("message", ev => {
      let reply: { ok?: boolean; sessionId?: string; transcoding?: boolean; error?: string }
      try {
        reply = JSON.parse(String(ev.data))
      } catch {
        return
      }
      if (reply.error) {
        finished = true
        stream.getTracks().forEach(t => t.stop())
        try { socket.close() } catch { /* already closed */ }
        reject(new Error(reply.error))
        return
      }
      if (!reply.ok) return

      // Two-second chunks: small enough that the agent hears the stream
      // close to live, large enough that the socket is not doing a round trip
      // per frame.
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 })
      recorder.ondataavailable = async e => {
        if (e.data.size === 0 || socket.readyState !== WebSocket.OPEN) return
        socket.send(await e.data.arrayBuffer())
        sent += e.data.size
        cb.onProgress(sent)
      }
      recorder.onerror = () => finish("The browser stopped recording the tab.")
      recorder.start(2000)

      cb.onLive({ sessionId: reply.sessionId ?? "", transcoding: !!reply.transcoding })
      resolve({ stop: () => finish("") })
    })
  })
}
