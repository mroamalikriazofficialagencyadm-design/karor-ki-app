import { Search, Globe, Film, PlayCircle, Radio, Upload, Clapperboard, Trophy } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useState } from "react";
import { useDetectRegion, getDetectRegionQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/",        label: "Home",   icon: Film        },
  { href: "/reels",   label: "Reels",  icon: PlayCircle  },
  { href: "/live",    label: "Live",   icon: Radio       },
  { href: "/sports",  label: "Sports", icon: Trophy      },
  { href: "/studio",  label: "Studio", icon: Clapperboard },
  { href: "/upload",  label: "Upload", icon: Upload      },
];

export function Header() {
  const [location, setLocation] = useLocation();
  const [searchQuery, setSearchQuery] = useState("");

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setLocation(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-background/80 backdrop-blur-xl">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-4">

        {/* Logo + Nav */}
        <div className="flex items-center gap-5 flex-shrink-0">
          <Link
            href="/"
            className="flex items-center gap-2 text-primary font-bold text-xl tracking-tight transition-transform hover:scale-105 active:scale-95"
          >
            <Film className="w-6 h-6" />
            <span className="hidden sm:inline">Karor Ki App</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                  href === "/live" && location === href
                    ? "bg-red-500/20 text-red-400 border border-red-500/20"
                    : location === href
                    ? "bg-primary/15 text-primary"
                    : "text-white/60 hover:text-white hover:bg-white/5"
                )}
              >
                <Icon className="w-4 h-4" />
                {label}
                {href === "/live" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                )}
              </Link>
            ))}
          </nav>
        </div>

        {/* Search */}
        <form onSubmit={handleSearch} className="flex-1 max-w-xl mx-auto relative group">
          <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors">
            <Search className="w-4 h-4" />
          </div>
          <Input
            type="search"
            placeholder="Search movies, reels, live channels..."
            className="w-full pl-10 pr-4 h-10 bg-white/5 border-white/10 focus-visible:ring-primary focus-visible:bg-white/10 rounded-full transition-all"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </form>

        {/* Region + auth */}
        <div className="flex items-center gap-3 flex-shrink-0">
          {region && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-sm font-medium text-muted-foreground shadow-sm">
              <Globe className="w-4 h-4 text-primary" />
              <span>{region.countryName}</span>
            </div>
          )}

          {/* Mobile shortcuts */}
          <div className="md:hidden flex items-center gap-1">
            <Link href="/reels" className="p-2 rounded-lg text-white/60 hover:text-primary transition-colors" aria-label="Reels">
              <PlayCircle className="w-5 h-5" />
            </Link>
            <Link href="/live" className="p-2 rounded-lg text-white/60 hover:text-red-400 transition-colors" aria-label="Live">
              <Radio className="w-5 h-5" />
            </Link>
            <Link href="/studio" className="p-2 rounded-lg text-white/60 hover:text-primary transition-colors" aria-label="Studio">
              <Clapperboard className="w-5 h-5" />
            </Link>
          </div>

          <Button
            variant="default"
            className="rounded-full font-semibold shadow-[0_0_20px_rgba(255,193,7,0.3)] hover:shadow-[0_0_30px_rgba(255,193,7,0.5)] transition-shadow"
          >
            Sign In
          </Button>
        </div>
      </div>
    </header>
  );
}
