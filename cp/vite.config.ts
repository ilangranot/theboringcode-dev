import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds into the website's own files; the Worker serves /cp/ to admins only (src/contributions/control_panel_page.js).
export default defineConfig({
  base: "/cp/",
  build: { outDir: "../public/cp", emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "./src") } },
})
