import { Shell } from "@/components/layout/Shell";
import { Link } from "wouter";
import { Film, Home, AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <Shell>
      <div className="container mx-auto px-4 py-24 flex flex-col items-center justify-center min-h-[60vh] text-center">
        <div className="w-24 h-24 rounded-full bg-destructive/10 flex items-center justify-center mb-8 relative">
          <div className="absolute inset-0 rounded-full border border-destructive/20 animate-ping" />
          <AlertCircle className="w-12 h-12 text-destructive" />
        </div>
        
        <h1 className="text-4xl sm:text-5xl font-bold text-white mb-4 tracking-tight">
          Page Not Found
        </h1>
        
        <p className="text-muted-foreground text-lg max-w-md mx-auto mb-10">
          The cinema you're looking for seems to have closed. Let's get you back to the lobby where the action is.
        </p>
        
        <Link href="/" className="inline-flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-8 py-3 rounded-full hover:bg-primary/90 transition-colors shadow-[0_0_20px_rgba(255,193,7,0.3)] hover:shadow-[0_0_30px_rgba(255,193,7,0.5)]">
          <Home className="w-5 h-5" />
          <span>Return to Lobby</span>
        </Link>
      </div>
    </Shell>
  );
}
