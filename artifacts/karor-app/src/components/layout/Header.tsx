import { Search, Globe, PlayCircle, Radio, Upload, Clapperboard, Trophy, X, Film, LogOut, User, Crown, Gift } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useState } from "react";
import { useDetectRegion, getDetectRegionQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

const NAV_LINKS = [
  { href: "/",        label: "Home",   icon: Film        },
  { href: "/reels",   label: "Reels",  icon: PlayCircle  },
  { href: "/live",    label: "Live",   icon: Radio,  live: true },
  { href: "/sports",  label: "Sports", icon: Trophy      },
  { href: "/studio",  label: "Studio", icon: Clapperboard },
  { href: "/upload",  label: "Upload", icon: Upload      },
];

export function Header() {
  const [location, setLocation] = useLocation();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen,  setSearchOpen]  = useState(false);
  const [menuOpen,    setMenuOpen]    = useState(false);

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });

  const { user, displayName, isGuest, isVerified, signOut } = useAuth();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setLocation(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
      setSearchQuery("");
    }
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
  };

  /* ── Avatar initials ── */
  const initials = displayName
    ? displayName.slice(0, 2).toUpperCase()
    : user?.email?.slice(0, 2).toUpperCase() ?? "G";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-background/90 backdrop-blur-xl">

      {/* ── Mobile search overlay ── */}
      {searchOpen && (
        <div className="md:hidden absolute inset-0 z-10 flex items-center gap-2 px-3 bg-background/95 backdrop-blur-xl border-b border-white/10">
          <form onSubmit={handleSearch} className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              autoFocus type="search" placeholder="Search movies, reels, live..."
              className="w-full pl-9 pr-4 h-10 bg-white/5 border-white/10 rounded-full"
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            />
          </form>
          <button onClick={() => { setSearchOpen(false); setSearchQuery(""); }}
            className="p-2 rounded-lg text-white/60 hover:text-white flex-shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      <div className="container mx-auto px-3 sm:px-4 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-4">

        {/* ── Logo ── */}
        <Link href="/"
          className="flex items-center gap-2 font-bold text-lg md:text-xl tracking-tight transition-transform hover:scale-105 active:scale-95 flex-shrink-0">
          <div className="relative w-8 h-8 md:w-9 md:h-9 rounded-full overflow-hidden border-2 flex-shrink-0"
            style={{ borderColor: "#D4AF37", boxShadow: "0 0 10px rgba(212,175,55,0.5)" }}>
            <img src={`${import.meta.env.BASE_URL}malik-riaz-godra.jpg`}
              alt="Malik Riaz Godra" className="w-full h-full object-cover object-top" />
          </div>
          <span className="hidden sm:inline" style={{
            background: "linear-gradient(135deg, #FFFFFF 0%, #D4AF37 60%, #FFD700 100%)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text",
          }}>Malik Riaz Godra</span>
        </Link>

        {/* ── Desktop nav ── */}
        <nav className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map(({ href, label, icon: Icon, live }) => (
            <Link key={href} href={href}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                live && location === href
                  ? "bg-red-500/20 text-red-400 border border-red-500/20"
                  : location === href
                  ? "bg-primary/15 text-primary"
                  : "text-white/60 hover:text-white hover:bg-white/5",
              )}>
              <Icon className="w-4 h-4" />
              {label}
              {live && <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />}
            </Link>
          ))}
        </nav>

        {/* ── Desktop search ── */}
        <form onSubmit={handleSearch}
          className="hidden md:flex flex-1 max-w-xl mx-auto relative group">
          <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors">
            <Search className="w-4 h-4" />
          </div>
          <Input type="search" placeholder="Search movies, reels, live channels..."
            className="w-full pl-10 pr-4 h-10 bg-white/5 border-white/10 focus-visible:ring-primary focus-visible:bg-white/10 rounded-full transition-all"
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
          />
        </form>

        {/* ── Right controls ── */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">

          {/* Region badge — desktop only */}
          {region && (
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm font-medium text-muted-foreground">
              <Globe className="w-4 h-4 text-primary" />
              <span>{region.countryName}</span>
            </div>
          )}

          {/* Mobile search icon */}
          <button onClick={() => setSearchOpen(true)}
            className="md:hidden p-2 rounded-lg text-white/60 hover:text-white transition-colors"
            aria-label="Search">
            <Search className="w-5 h-5" />
          </button>

          {/* ── VIP crown ── */}
          <Link href="/vip">
            <button
              className="relative flex items-center justify-center w-9 h-9 rounded-xl transition-all hover:scale-105 active:scale-95"
              style={{
                background: "linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)",
                boxShadow: "0 0 12px rgba(139,92,246,0.45)",
              }}
              title="VIP"
              aria-label="VIP"
            >
              <Crown className="w-4 h-4 text-yellow-300" fill="currentColor" />
            </button>
          </Link>

          {/* ── Rewards / Gift ── */}
          <Link href="/vip">
            <button
              className="relative flex items-center justify-center w-9 h-9 rounded-xl transition-all hover:scale-105 active:scale-95"
              style={{
                background: "linear-gradient(135deg, #F59E0B 0%, #D97706 100%)",
                boxShadow: "0 0 12px rgba(245,158,11,0.45)",
              }}
              title="VIP & Rewards"
              aria-label="VIP & Rewards"
            >
              <Gift className="w-4 h-4 text-white" />
              {/* Notification dot */}
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-red-500 border border-background animate-pulse" />
            </button>
          </Link>

          {/* ── Auth area ── */}
          {isGuest ? (
            /* Not signed in → Sign In button */
            <Link href="/login">
              <Button variant="default" size="sm"
                className="rounded-full font-semibold text-xs sm:text-sm px-3 sm:px-4 shadow-[0_0_20px_rgba(255,193,7,0.3)] hover:shadow-[0_0_30px_rgba(255,193,7,0.5)] transition-shadow">
                Sign In
              </Button>
            </Link>
          ) : (
            /* Signed in → avatar + name + verified badge + dropdown */
            <div className="relative">
              <button
                onClick={() => setMenuOpen(v => !v)}
                className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-white/5 border border-white/10 hover:border-white/20 transition-colors"
              >
                {/* Avatar circle */}
                <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)" }}>
                  {initials}
                </div>

                {/* Name + badge — hidden on very small screens */}
                <span className="hidden sm:flex items-center gap-1 text-sm font-medium text-white/80 max-w-[120px] truncate">
                  {displayName || user?.email?.split("@")[0] || "User"}
                  {isVerified && <VerifiedBadge size="sm" />}
                </span>

                {/* Badge only on small screens (no name) */}
                {isVerified && (
                  <span className="sm:hidden">
                    <VerifiedBadge size="sm" />
                  </span>
                )}
              </button>

              {/* Dropdown menu */}
              {menuOpen && (
                <>
                  {/* Backdrop */}
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-52 z-50 rounded-2xl border border-white/10 shadow-2xl overflow-hidden"
                    style={{ background: "rgba(10,10,20,0.95)", backdropFilter: "blur(20px)" }}>

                    {/* User info */}
                    <div className="px-4 py-3 border-b border-white/8">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">
                          {displayName || user?.email?.split("@")[0] || "User"}
                        </span>
                        {isVerified && <VerifiedBadge size="sm" />}
                      </div>
                      {user?.email && (
                        <p className="text-xs text-white/40 truncate mt-0.5">{user.email}</p>
                      )}
                      {isVerified && (
                        <p className="text-xs text-blue-400 mt-1 flex items-center gap-1">
                          <VerifiedBadge size="sm" /> Verified account
                        </p>
                      )}
                    </div>

                    {/* Menu items */}
                    <div className="p-1.5 space-y-0.5">
                      <Link href="/profile" onClick={() => setMenuOpen(false)}>
                        <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-white/70 hover:text-white hover:bg-white/5 transition-colors text-left">
                          <User className="w-4 h-4" /> My Profile
                        </button>
                      </Link>
                      <button
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors">
                        <LogOut className="w-4 h-4" /> Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
