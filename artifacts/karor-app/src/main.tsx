import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { initPerformanceEngine } from "@/lib/performance-engine";

// Boot the memory manager + frame scheduler before first render
const cleanupEngine = initPerformanceEngine();

if (import.meta.hot) {
  import.meta.hot.dispose(cleanupEngine);
}

createRoot(document.getElementById("root")!).render(<App />);
