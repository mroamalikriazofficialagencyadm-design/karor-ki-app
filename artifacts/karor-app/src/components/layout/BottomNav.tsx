/**
 * BottomNav — mobile bottom tab bar.
 * Visible only on screens smaller than `md` (768 px).
 */
import type { LucideProps } from "lucide-react";
import { Film, PlayCircle, Tv2, MessageSquare, Video, Store, Gamepad2 } from "lucide-react";
import { Link, useLocation } from "wouter";
import type { ForwardRefExoticComponent, RefAttributes } from "react";
import { cn } from "@/lib/utils";

type LucideIcon = ForwardRefExoticComponent<Omit<LucideProps, "ref"> & RefAttributes<SVGSVGElement>>;

const TABS: Array<{
  href: string;
  label: string;
  Icon: LucideIcon;
  live: boolean;
  accent?: boolean;
}> = [
  { href: "/",        label: "Home",    Icon: Film,          live: false },
  { href: "/reels",   label: "Reels",   Icon: PlayCircle,    live: false },
  { href: "/free-movies", label: "Movies", Icon: Video,        live: false },
  { href: "/free-tv", label: "Free TV", Icon: Tv2,           live: true  },
  { href: "/games",   label: "Games",   Icon: Gamepad2,      live: false },
  { href: "/market",  label: "Market",  Icon: Store,         live: false, accent: true },
  { href: "/malik",   label: "Malik",   Icon: MessageSquare, live: false },
];

export function BottomNav() {
  const [location] = useLocation();

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-white/10 bg-background/95 backdrop-blur-xl">
      <div className="flex items-stretch">
        {TABS.map(({ href, label, Icon, live, accent }) => {
          const isActive = href === "/" ? location === "/" : location.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-w-0 transition-colors relative",
                isActive
                  ? live
                    ? "text-red-400"
                    : accent
                    ? "text-yellow-400"
                    : "text-primary"
                  : "text-white/40 hover:text-white/70"
              )}
            >
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 1.8} />
                {live && (
                  <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                )}
                {accent && !isActive && (
                  <span className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-yellow-400" />
                )}
              </div>
              <span
                className={cn(
                  "text-[8px] font-semibold leading-none tracking-wide truncate w-full text-center",
                  isActive ? "opacity-100" : "opacity-60"
                )}
              >
                {label}
              </span>
              {isActive && (
                <span className={cn(
                  "absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full",
                  live ? "bg-red-400" : accent ? "bg-yellow-400" : "bg-primary"
                )} />
              )}
            </Link>
          );
        })}
      </div>

      <div className="h-safe-area-bottom bg-background/95" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }} />
    </nav>
  );
}
