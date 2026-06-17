import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { initPerformanceEngine } from "@/lib/performance-engine";
import { registerServiceWorker } from "@/lib/sw-registration";
import { PageErrorBoundary } from "@/components/ErrorBoundary";

// Boot the memory manager + frame scheduler before first render
const cleanupEngine = initPerformanceEngine();

if (import.meta.hot) {
  import.meta.hot.dispose(cleanupEngine);
}

createRoot(document.getElementById("root")!).render(
  <PageErrorBoundary>
    <App />
  </PageErrorBoundary>
);

// Register service worker after render (non-blocking)
// Provides Cache-First for all static JS/CSS chunks → zero origin bandwidth on repeat visits
void registerServiceWorker();
