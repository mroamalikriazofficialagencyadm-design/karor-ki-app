/**
 * DesktopSidebar — YouTube-style persistent left navigation.
 *
 * Visibility:
 *   • < lg (1024px)  : hidden — BottomNav handles mobile navigation
 *   • lg – xl        : icon-only strip (w-16 / 64 px)
 *   • xl+            : full labels panel (w-60 / 240 px)
 *
 * The sidebar is sticky relative to the content area so it stays visible
 * while the main content scrolls. The `overflow-y-auto` allows the sidebar
 * itself to scroll if nav items exceed the viewport height.
 */
import { Link, useLocation } from "wouter";
import {
  Film, PlayCircle, Radio, Trophy,
  Tv2, ShoppingBag, GraduationCap, TrendingUp, MessageSquare,
  Clapperboard, Upload, Star, Globe, User, LogIn, LayoutGrid, Video, Gamepad2, Bot, Store,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

/* ── Nav data ────────────────────────────────────────────────────────────────*/

const SECTIONS = [
  {
    id: "primary",
    label: "Menu",
    items: [
      { href: "/",        label: "Home",        Icon: Film,           live: false },
      { href: "/reels",   label: "Reels",       Icon: PlayCircle,     live: false },
      { href: "/live",    label: "Live TV",     Icon: Radio,          live: true  },
      { href: "/sports",  label: "Sports",      Icon: Trophy,         live: false },
    ],
  },
  {
    id: "explore",
    label: "Explore",
    items: [
      { href: "/catalog",      label: "Catalog",       Icon: LayoutGrid,      live: false },
      { href: "/stream",       label: "Global Stream", Icon: Globe,           live: false },
      { href: "/free-movies",  label: "Movies",        Icon: Video,           live: false },
      { href: "/free-tv",      label: "Free TV",       Icon: Tv2,             live: false },
      { href: "/games",        label: "Games",         Icon: Gamepad2,        live: false },
      { href: "/education",    label: "Education",     Icon: GraduationCap,   live: false },
    ],
  },
  {
    id: "engage",
    label: "Engage",
    items: [
      { href: "/market",   label: "Market",      Icon: Store,          live: false },
      { href: "/shopping", label: "Shopping",    Icon: ShoppingBag,    live: false },
      { href: "/trading",  label: "Trading",     Icon: TrendingUp,     live: false },
      { href: "/malik",    label: "Malik Chat",  Icon: MessageSquare,  live: false },
    ],
  },
  {
    id: "create",
    label: "Create",
    items: [
      { href: "/studio",        label: "Studio",        Icon: Clapperboard,   live: false },
      { href: "/upload",        label: "Upload",        Icon: Upload,         live: false },
      { href: "/vip",           label: "VIP",           Icon: Star,           live: false },
      { href: "/self-healing",  label: "Malik AI",      Icon: Bot,            live: false },
    ],
  },
] as const;

/* ── NavItem ─────────────────────────────────────────────────────────────────*/

function NavItem({
  href, label, Icon, live, isActive, collapsed,
}: {
  href: string; label: string; Icon: React.ElementType;
  live: boolean; isActive: boolean; collapsed: boolean;
}) {
  return (
    <Link href={href}>
      <div
        title={collapsed ? label : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-xl transition-all duration-150 select-none cursor-pointer",
          collapsed ? "justify-center p-3" : "px-3 py-2.5",
          isActive
            ? live
              ? "bg-red-500/15 text-red-400"
              : "bg-primary/15 text-primary"
            : "text-white/45 hover:text-white hover:bg-white/6",
        )}
      >
        <div className="relative flex-shrink-0">
          <Icon className={cn("transition-all", collapsed ? "w-5 h-5" : "w-4 h-4")} strokeWidth={isActive ? 2.5 : 1.8} />
          {live && (
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
          )}
        </div>
        {!collapsed && (
          <span className={cn("text-sm font-medium leading-none truncate", isActive && "font-semibold")}>
            {label}
          </span>
        )}
        {!collapsed && isActive && (
          <span className={cn("ml-auto w-1.5 h-1.5 rounded-full flex-shrink-0", live ? "bg-red-400" : "bg-primary")} />
        )}
      </div>
    </Link>
  );
}

/* ── Main ────────────────────────────────────────────────────────────────────*/

export function DesktopSidebar() {
  const [location] = useLocation();
  const { user, displayName, isGuest, isVerified } = useAuth();

  /* collapsed = icon-only strip (lg). expanded = full labels (xl+).
     We can't use JS for this since it's CSS-driven — render both and
     switch visibility with Tailwind's responsive prefix. */

  const initials = displayName
    ? displayName.slice(0, 2).toUpperCase()
    : user?.email?.slice(0, 2).toUpperCase() ?? "G";

  function isActive(href: string) {
    if (href === "/") return location === "/";
    return location.startsWith(href);
  }

  /* Sidebar inner content — shared between collapsed and expanded views */
  function SidebarContent({ collapsed }: { collapsed: boolean }) {
    return (
      <div className={cn(
        "flex flex-col h-full py-3",
        collapsed ? "items-center px-2" : "px-3",
      )}>

        {/* Navigation sections */}
        <div className="flex-1 space-y-0.5 overflow-y-auto scrollbar-none">
          {SECTIONS.map((section, si) => (
            <div key={section.id}>
              {/* Section label — only in expanded mode */}
              {!collapsed && si > 0 && (
                <p className="text-[9px] font-bold tracking-widest text-white/20 uppercase px-3 pt-4 pb-1.5">
                  {section.label}
                </p>
              )}
              {collapsed && si > 0 && (
                <div className="h-px bg-white/8 my-2 mx-2" />
              )}
              {section.items.map(item => (
                <NavItem
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  Icon={item.Icon}
                  live={item.live}
                  isActive={isActive(item.href)}
                  collapsed={collapsed}
                />
              ))}
            </div>
          ))}
        </div>

        {/* Bottom: auth area */}
        <div className={cn("border-t border-white/8 pt-3 mt-3", collapsed ? "w-full" : "")}>
          {isGuest ? (
            <Link href="/login">
              <div title={collapsed ? "Sign In" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl transition-colors cursor-pointer",
                  "text-white/40 hover:text-white hover:bg-white/6",
                  collapsed ? "justify-center p-3" : "px-3 py-2.5",
                )}>
                <LogIn className={cn(collapsed ? "w-5 h-5" : "w-4 h-4")} />
                {!collapsed && <span className="text-sm font-medium">Sign In</span>}
              </div>
            </Link>
          ) : (
            <Link href="/profile">
              <div title={collapsed ? (displayName || "Profile") : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl transition-colors cursor-pointer",
                  "text-white/60 hover:text-white hover:bg-white/6",
                  collapsed ? "justify-center p-3" : "px-3 py-2.5",
                )}>
                {/* Avatar */}
                <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0"
                  style={{ background: "linear-gradient(135deg,#7c3aed,#4f46e5)" }}>
                  {initials}
                </div>
                {!collapsed && (
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-white/80 truncate">
                        {displayName || user?.email?.split("@")[0] || "Profile"}
                      </span>
                      {isVerified && <VerifiedBadge size="sm" />}
                    </div>
                    <p className="text-[9px] text-white/30 truncate">{user?.email ?? ""}</p>
                  </div>
                )}
                {!collapsed && isVerified && <User className="w-3.5 h-3.5 text-white/25 flex-shrink-0" />}
              </div>
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/*
        Two renders, both always mounted but toggled with `hidden`:
          collapsed  — shown on lg only (1024-1279px)
          expanded   — shown on xl+ (1280px+)
        This avoids needing JS for the breakpoint and keeps animations off.
      */}

      {/* Collapsed (icon strip): lg only */}
      <aside
        className={cn(
          "hidden lg:flex xl:hidden flex-col flex-shrink-0",
          "sticky top-14 md:top-16 h-[calc(100vh-3.5rem)] md:h-[calc(100vh-4rem)]",
          "w-16 border-r border-white/8 bg-background/50",
          "overflow-y-auto scrollbar-none",
        )}
        aria-label="Sidebar navigation (collapsed)"
      >
        <SidebarContent collapsed={true} />
      </aside>

      {/* Expanded (full labels): xl+ */}
      <aside
        className={cn(
          "hidden xl:flex flex-col flex-shrink-0",
          "sticky top-14 md:top-16 h-[calc(100vh-3.5rem)] md:h-[calc(100vh-4rem)]",
          "w-60 2xl:w-64 border-r border-white/8 bg-background/50",
          "overflow-y-auto scrollbar-none",
        )}
        aria-label="Sidebar navigation"
      >
        <SidebarContent collapsed={false} />
      </aside>
    </>
  );
}
