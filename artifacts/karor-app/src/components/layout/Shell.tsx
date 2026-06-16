import { Header } from "./Header";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30 selection:text-primary">
      <Header />
      <main className="flex-1 w-full relative z-0">
        {children}
      </main>
      <footer className="border-t border-white/5 py-12 mt-20 bg-black/40">
        <div className="container mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-primary/20 flex items-center justify-center text-primary font-bold">K</div>
            <span className="font-semibold text-white/80">Karor Ki App</span>
          </div>
          <p>© {new Date().getFullYear()} Global Entertainment. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
