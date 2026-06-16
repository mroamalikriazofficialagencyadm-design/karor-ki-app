import { Header } from "./Header";
import { BottomNav } from "./BottomNav";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30 selection:text-primary">
      <Header />
      {/* pb-20 on mobile gives clearance above the fixed BottomNav bar */}
      <main className="flex-1 w-full relative z-0 pb-20 md:pb-0">
        {children}
      </main>
      <footer className="border-t border-white/5 py-12 mt-20 bg-black/40 mb-16 md:mb-0">
        <div className="container mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center text-primary font-bold">K</div>
            <span className="font-semibold text-white/80">Karor Ki App</span>
          </div>
          <p>© {new Date().getFullYear()} Global Entertainment. All rights reserved.</p>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
