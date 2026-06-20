/**
 * Shell — adaptive layout wrapper for all standard pages.
 *
 * Layout per device class:
 *
 *   Mobile (< lg):
 *     ┌────────────────────┐
 *     │     Header          │  sticky, h-14
 *     ├────────────────────┤
 *     │     <children>      │  flex-1, pb-20 (BottomNav clearance)
 *     ├────────────────────┤
 *     │     BottomNav       │  fixed, h-14
 *     └────────────────────┘
 *
 *   Tablet (md – lg):
 *     ┌────────────────────┐
 *     │     Header          │  sticky, h-16
 *     ├────────────────────┤
 *     │     <children>      │  full width
 *     ├────────────────────┤
 *     │     (BottomNav hidden) │
 *     └────────────────────┘
 *
 *   Laptop / PC / LCD (lg – xl):
 *     ┌────────────────────────────┐
 *     │         Header              │  sticky, h-16
 *     ├────┬───────────────────────┤
 *     │ 🗗  │                       │
 *     │ 64 │    <children>          │
 *     │    │                       │
 *     └────┴───────────────────────┘
 *     (DesktopSidebar: 64px icon strip)
 *
 *   Desktop / LCD / TV (xl+):
 *     ┌──────────────────────────────────┐
 *     │           Header                  │  sticky, h-16
 *     ├───────────┬──────────────────────┤
 *     │           │                      │
 *     │  Sidebar  │    <children>         │
 *     │  (240px)  │                      │
 *     │           │                      │
 *     └───────────┴──────────────────────┘
 */
import { Header }         from "./Header";
import { BottomNav }      from "./BottomNav";
import { DesktopSidebar } from "./DesktopSidebar";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30 selection:text-primary">
      <Header />

      {/* Content row — sidebar + main */}
      <div className="flex flex-1 overflow-hidden">
        <DesktopSidebar />

        <main className="flex-1 min-w-0 overflow-x-hidden relative z-0 pb-20 lg:pb-6">
          {children}
        </main>
      </div>

      <footer className="border-t border-white/5 py-10 bg-black/40 mb-16 md:mb-0">
        <div className="container mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl overflow-hidden flex-shrink-0">
              <img src={`${import.meta.env.BASE_URL}app-icon.jpg`} alt="Karor Ki App" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-white/80">Karor Ki App</span>
          </div>
          <div className="flex items-center gap-4 flex-wrap justify-center">
            <p>© {new Date().getFullYear()} Karor Ki App · 195 Countries · All rights reserved.</p>
            <a href="/legal" className="underline hover:text-white/70 transition-colors whitespace-nowrap">Legal &amp; DMCA</a>
          </div>
        </div>
      </footer>

      <BottomNav />
    </div>
  );
}
