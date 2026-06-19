/**
 * BottomNav — mobile bottom tab bar.
 * Visible only on screens smaller than `md` (768 px).
 *
 * Supports optional `query` field so two tabs can share the same base path
 * but stay independently highlighted via URL search params (e.g. ?tab=ai).
 */
import type { LucideProps } from "lucide-react";
import { Film, Tv2, MessageSquare, Video, Store, Gamepad2, Brain } from "lucide-react";
import { Link, useLocation } from "wouter";
import type { ForwardRefExoticComponent, RefAttributes } from "react";
import { cn } from "@/lib/utils";

type LucideIcon = ForwardRefExoticComponent<Omit<LucideProps, "ref"> & RefAttributes<SVGSVGElement>>;

const TABS: Array<{
  href: string;      // navigation target (may include ?query)
  basePath: string;  // pathname-only portion for active matching
  label: string;
  Icon: LucideIcon;
  live: boolean;
  accent?: boolean;
  query?: string;    // if set, also require this search-param substring to be "active"
}> = [
  { href: "/",              basePath: "/",         label: "Home",     Icon: Film,          live: false },
  { href: "/market?tab=ai", basePath: "/market",   label: "AI Tools", Icon: Brain,         live: false, accent: true,  query: "tab=ai" },
  { href: "/free-movies",   basePath: "/free-movies", label: "Movies",Icon: Video,         live: false },
  { href: "/free-tv",       basePath: "/free-tv",  label: "Free TV",  Icon: Tv2,           live: true  },
  { href: "/games",         basePath: "/games",    label: "Games",    Icon: Gamepad2,      live: false },
  { href: "/market",        basePath: "/market",   label: "Market",   Icon: Store,         live: false },
  { href: "/malik",         basePath: "/malik",    label: "Malik",    Icon: MessageSquare, live: false },
];

export function BottomNav() {
  const [location] = useLocation();
  // Read search string directly from window so query-param checks work
  const search = typeof window !== "undefined" ? window.location.search : "";

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-white/10 bg-background/95 backdrop-blur-xl">
      <div className="flex items-stretch">
        {TABS.map(({ href, basePath, label, Icon, live, accent, query }) => {
          // Determine active state
          let isActive: boolean;
          if (basePath === "/") {
            isActive = location === "/";
          } else if (query) {
            // Tab is only active when BOTH path and query param match
            isActive = location.startsWith(basePath) && search.includes(query);
          } else if (basePath === "/market") {
            // "Market" tab is active on /market BUT only when AI Tools query is absent
            isActive = location.startsWith(basePath) && !search.includes("tab=ai");
          } else {
            isActive = location.startsWith(basePath);
          }

          return (
            <Link
              key={label}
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
