import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import { ControlPanel } from "@/control-panel"
import { ThemeProvider } from "@/components/theme-provider"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <ControlPanel />
    </ThemeProvider>
  </StrictMode>
)
