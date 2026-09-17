import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // `autoUpdate`, with the worker taking over the page as soon as it
      // installs. A service worker that serves yesterday's build is the
      // classic way an app "stops loading" for reasons nobody can see, and
      // this estate has been bitten by exactly that before. The cost of
      // reloading a tab is nothing; the cost of a stale shell is an hour of
      // someone's evening.
      registerType: "autoUpdate",
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        // Push notifications ("your clips are ready"). Kept as a plain file in
        // public/ so the generated worker stays generated.
        importScripts: ["push-sw.js"],
        // The shell only. Never the API: those answers are somebody's signed-in
        // data, and a cache in the browser profile outlives their session.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          // Server routes. The sign-in round trip and the media files must
          // reach the server, not be answered with the app shell.
          /^\/api\//,
          /^\/ws/,
          /^\/media\//,
        ],
        // A render can be tens of megabytes; precaching one would be absurd.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      includeAssets: ["crewcut-mark.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Crewcut",
        short_name: "Crewcut",
        description: "Point it at something and clips come out.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#0a0a0b",
        theme_color: "#0a0a0b",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
})
