/**
 * CountryCodePicker — searchable country dial-code selector.
 * Covers all ~250 countries from ALL_COUNTRIES.
 * Search matches on country name, ISO code, or dial code.
 */
import { useState, useRef, useEffect } from "react";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { type CountryCode, ALL_COUNTRIES, isoToFlag, DEFAULT_COUNTRY } from "@/lib/all-country-codes";

export type { CountryCode };
export { ALL_COUNTRIES, isoToFlag, DEFAULT_COUNTRY };

interface Props {
  value: CountryCode;
  onChange: (c: CountryCode) => void;
  /** Extra classes on the trigger button */
  className?: string;
  /** Show full country name in trigger (default: flag + dial only) */
  showName?: boolean;
}

export function CountryCodePicker({ value, onChange, className, showName = false }: Props) {
  const [open,  setOpen]  = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef    = useRef<HTMLInputElement>(null);

  // Close on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  // Focus search when dropdown opens
  useEffect(() => {
    if (open) setTimeout(() => searchRef.current?.focus(), 50);
  }, [open]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? ALL_COUNTRIES.filter(c =>
        c.name.toLowerCase().includes(q) ||
        c.dial.includes(q) ||
        c.iso2.toLowerCase().includes(q)
      )
    : ALL_COUNTRIES;

  function select(c: CountryCode) {
    onChange(c);
    setOpen(false);
    setQuery("");
  }

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={cn(
          "flex items-center gap-1.5 px-3 py-3 rounded-xl bg-white/6 border border-white/10 text-white text-sm font-medium whitespace-nowrap shrink-0 hover:border-purple-500/30 transition-colors",
          open && "border-purple-500/40",
          className,
        )}
      >
        <span className="text-base leading-none">{isoToFlag(value.iso2)}</span>
        {showName && <span className="text-white/70 text-xs max-w-[80px] truncate">{value.name}</span>}
        <span className="text-white/80 font-mono text-xs">{value.dial}</span>
        <ChevronDown className={cn("w-3 h-3 text-white/30 transition-transform", open && "rotate-180")} />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-[100] top-full mt-1.5 left-0 w-72 rounded-2xl border border-white/12 bg-[#0f0f18] shadow-2xl overflow-hidden">
          {/* Search bar */}
          <div className="p-2 border-b border-white/8">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/6 border border-white/8">
              <Search className="w-3.5 h-3.5 text-white/30 shrink-0" />
              <input
                ref={searchRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Escape") { setOpen(false); setQuery(""); }
                  if (e.key === "Enter" && filtered.length > 0) select(filtered[0]!);
                }}
                placeholder="Search country or code…"
                className="flex-1 bg-transparent text-white text-sm placeholder:text-white/25 focus:outline-none"
              />
              {query && (
                <button onClick={() => setQuery("")} className="text-white/30 hover:text-white/60 text-xs">✕</button>
              )}
            </div>
          </div>

          {/* Country list */}
          <div className="overflow-y-auto max-h-60 overscroll-contain">
            {filtered.length === 0 ? (
              <p className="text-white/30 text-sm text-center py-6">No countries found</p>
            ) : (
              filtered.map(c => (
                <button
                  key={`${c.iso2}-${c.dial}`}
                  onClick={() => select(c)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/6 transition-colors",
                    value.iso2 === c.iso2 && value.dial === c.dial && "bg-purple-500/10",
                  )}
                >
                  <span className="text-xl leading-none w-7 text-center">{isoToFlag(c.iso2)}</span>
                  <span className="flex-1 text-white/75 text-sm truncate">{c.name}</span>
                  <span className="text-white/35 text-xs font-mono shrink-0">{c.dial}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
