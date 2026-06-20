/**
 * Admin Content Panel — /admin/content
 *
 * Password-protected (ADMIN_SECRET env var). The secret is entered once and
 * stored in sessionStorage; it's sent as the X-Admin-Secret header.
 *
 * Features:
 *   - Add new media items (title, type, URL, country, language, thumbnail, etc.)
 *   - List all active content with inline edit / delete
 *   - Country → language auto-detection
 *   - YouTube URL thumbnail preview
 */
import { useState, useEffect, useCallback } from "react";
import { useWebView } from "@/context/WebViewContext";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Plus, Pencil, Trash2, X, Check, ExternalLink,
  Film, Tv, PlaySquare, Globe, AlertCircle, Loader2, RefreshCw, Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { COUNTRY_OPTIONS, getLangForCountry, getLangName, flagEmoji, LANGUAGE_OPTIONS } from "@/lib/country-language";

const BASE  = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api   = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ─────────────────────────────────────────────────────────────────────
interface MediaItem {
  id: number; title: string; type: "movie" | "drama" | "clip";
  videoUrl: string; country: string; language: string;
  thumbnailUrl: string | null; description: string | null;
  year: number | null; durationSecs: number | null; isActive: boolean;
  isFeatured: boolean;
  createdAt: string;
}
interface BrowseResponse { items: MediaItem[]; total: number; pages: number; }

type ContentType = "movie" | "drama" | "clip";

const TYPE_OPTS: { value: ContentType; label: string; icon: React.ReactNode }[] = [
  { value: "movie", label: "Movie",      icon: <Film className="w-4 h-4" /> },
  { value: "drama", label: "Drama",      icon: <Tv className="w-4 h-4" /> },
  { value: "clip",  label: "Short Clip", icon: <PlaySquare className="w-4 h-4" /> },
];

const TYPE_BADGE: Record<string, string> = {
  movie: "bg-blue-500/15 text-blue-300",
  drama: "bg-purple-500/15 text-purple-300",
  clip:  "bg-emerald-500/15 text-emerald-300",
};

// ── YouTube helpers ───────────────────────────────────────────────────────────
function youtubeId(url: string) {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m?.[1] ?? null;
}

// ── Blank form state ──────────────────────────────────────────────────────────
const BLANK = {
  title:        "",
  type:         "movie" as ContentType,
  videoUrl:     "",
  country:      "",
  language:     "",
  thumbnailUrl: "",
  description:  "",
  year:         "",
  durationSecs: "",
};

// ── Form component ────────────────────────────────────────────────────────────
function MediaForm({
  initial, onSave, onCancel, secret,
}: {
  initial?: Partial<typeof BLANK & { id?: number }>;
  onSave: () => void;
  onCancel: () => void;
  secret: string;
}) {
  const [form,    setForm]    = useState({ ...BLANK, ...initial });
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");
  const isEdit = !!(initial as { id?: number } | undefined)?.id;

  const set = (k: keyof typeof BLANK, v: string) => setForm(f => ({ ...f, [k]: v }));

  // Auto-detect language from country
  useEffect(() => {
    if (form.country && !form.language) {
      set("language", getLangForCountry(form.country));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.country]);

  // Auto-fill YouTube thumbnail
  const ytId = youtubeId(form.videoUrl);
  useEffect(() => {
    if (ytId && !form.thumbnailUrl) {
      set("thumbnailUrl", `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.title.trim())   { setError("Title is required."); return; }
    if (!form.videoUrl.trim()){ setError("Video URL is required."); return; }
    if (!form.country)        { setError("Country is required."); return; }
    if (!form.language)       { setError("Language is required."); return; }

    setSaving(true);
    try {
      const body = {
        title:        form.title.trim(),
        type:         form.type,
        videoUrl:     form.videoUrl.trim(),
        country:      form.country.toUpperCase(),
        language:     form.language.toLowerCase(),
        thumbnailUrl: form.thumbnailUrl.trim() || null,
        description:  form.description.trim()  || null,
        year:         form.year ? parseInt(form.year, 10) : null,
        durationSecs: form.durationSecs ? parseInt(form.durationSecs, 10) : null,
      };

      const id  = (initial as { id?: number } | undefined)?.id;
      const url = id ? api(`/media/${id}`) : api("/media");
      const res = await fetch(url, {
        method:  id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Secret": secret },
        body:    JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setError(data.error ?? "Save failed.");
        return;
      }
      onSave();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Type selector */}
      <div>
        <label className="text-white/50 text-xs font-semibold uppercase tracking-wider mb-2 block">Content Type</label>
        <div className="flex gap-2">
          {TYPE_OPTS.map(opt => (
            <button key={opt.value} type="button" onClick={() => set("type", opt.value)}
              className={cn("flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-sm font-semibold transition-all",
                form.type === opt.value
                  ? "bg-purple-600 border-purple-500 text-white"
                  : "bg-white/5 border-white/10 text-white/40 hover:text-white/60")}>
              {opt.icon}{opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Title */}
      <Field label="Title *">
        <input value={form.title} onChange={e => set("title", e.target.value)}
          placeholder="e.g. Inception, Ertugrul S01E01, Funny Cat Compilation"
          className={inputCls} required />
      </Field>

      {/* Video URL */}
      <Field label="Video URL *" hint={ytId ? `YouTube ID: ${ytId} ✓` : "YouTube or direct video URL"}>
        <input value={form.videoUrl} onChange={e => set("videoUrl", e.target.value)}
          placeholder="https://www.youtube.com/watch?v=... or https://..."
          className={inputCls} type="url" required />
      </Field>

      {/* Country + Language row */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Country *">
          <select value={form.country} onChange={e => { set("country", e.target.value); set("language", getLangForCountry(e.target.value)); }}
            className={inputCls} required>
            <option value="">Select country</option>
            {COUNTRY_OPTIONS.map(c => (
              <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Language *">
          <select value={form.language} onChange={e => set("language", e.target.value)} className={inputCls} required>
            <option value="">Select language</option>
            {LANGUAGE_OPTIONS.map(l => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </Field>
      </div>

      {/* Thumbnail URL */}
      <Field label="Thumbnail URL" hint="Auto-filled for YouTube">
        <div className="flex gap-2">
          <input value={form.thumbnailUrl} onChange={e => set("thumbnailUrl", e.target.value)}
            placeholder="https://..." className={cn(inputCls, "flex-1")} />
          {form.thumbnailUrl && (
            <img src={form.thumbnailUrl} alt="" className="w-16 h-10 rounded-lg object-cover border border-white/10 flex-shrink-0" />
          )}
        </div>
      </Field>

      {/* Description */}
      <Field label="Description">
        <textarea value={form.description} onChange={e => set("description", e.target.value)}
          placeholder="Short description…" rows={2}
          className={cn(inputCls, "resize-none")} />
      </Field>

      {/* Year + Duration row */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Year">
          <input value={form.year} onChange={e => set("year", e.target.value)}
            placeholder="e.g. 2024" type="number" min={1888} max={2100} className={inputCls} />
        </Field>
        <Field label="Duration (seconds)">
          <input value={form.durationSecs} onChange={e => set("durationSecs", e.target.value)}
            placeholder="e.g. 5400" type="number" min={1} className={inputCls} />
        </Field>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-red-500/12 border border-red-500/20 text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 pt-1">
        <button type="button" onClick={onCancel}
          className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/50 text-sm font-semibold hover:bg-white/8 transition-colors">
          Cancel
        </button>
        <button type="submit" disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-purple-600 text-white text-sm font-bold hover:bg-purple-500 disabled:opacity-50 transition-colors">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          {isEdit ? "Save Changes" : "Add Media"}
        </button>
      </div>
    </form>
  );
}

const inputCls = "w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/40 transition-colors";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-white/50 text-xs font-semibold uppercase tracking-wider">{label}</label>
        {hint && <span className="text-white/30 text-[11px]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AdminContentPage() {
  const { openWebView } = useWebView();
  const [secret,    setSecret]    = useState(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [secretIn,  setSecretIn]  = useState("");
  const [authErr,   setAuthErr]   = useState("");
  const [data,      setData]      = useState<BrowseResponse | null>(null);
  const [loading,   setLoading]   = useState(false);
  const [showAdd,   setShowAdd]   = useState(false);
  const [editing,   setEditing]   = useState<MediaItem | null>(null);
  const [deleting,  setDeleting]  = useState<number | null>(null);
  const [pinning,   setPinning]   = useState<number | null>(null);
  const [page,      setPage]      = useState(1);

  const fetchItems = useCallback(async () => {
    if (!secret) return;
    setLoading(true);
    try {
      const res  = await fetch(api(`/media?page=${page}&limit=20`), {
        headers: { "X-Admin-Secret": secret },
      });
      if (res.status === 401) { setSecret(""); sessionStorage.removeItem(SS_KEY); return; }
      const json = await res.json() as BrowseResponse;
      setData(json);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [secret, page]);

  useEffect(() => { void fetchItems(); }, [fetchItems]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretIn.trim()) return;
    setAuthErr("");
    const res = await fetch(api("/media?limit=1"), { headers: { "X-Admin-Secret": secretIn } });
    if (res.status === 401 || res.status === 503) {
      const d = await res.json() as { error?: string };
      setAuthErr(d.error ?? "Unauthorized.");
      return;
    }
    sessionStorage.setItem(SS_KEY, secretIn);
    setSecret(secretIn);
    setSecretIn("");
  };

  const handleDelete = async (id: number) => {
    setDeleting(id);
    try {
      const res = await fetch(api(`/media/${id}`), { method: "DELETE", headers: { "X-Admin-Secret": secret } });
      if (res.status === 401) { setSecret(""); sessionStorage.removeItem(SS_KEY); return; }
      if (!res.ok) {
        const d = await res.json().catch(() => ({} as { error?: string })) as { error?: string };
        alert(`Delete failed: ${d.error ?? res.statusText}`);
        return;
      }
      void fetchItems();
    } catch (err) {
      alert(`Delete failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setDeleting(null); }
  };

  const handleToggleFeatured = async (id: number, currentlyFeatured: boolean) => {
    setPinning(id);
    try {
      if (currentlyFeatured) {
        await fetch(api(`/admin/media/${id}/feature`), { method: "DELETE", headers: { "X-Admin-Secret": secret } });
      } else {
        await fetch(api(`/admin/media/${id}/feature`), {
          method: "POST",
          headers: { "X-Admin-Secret": secret, "Content-Type": "application/json" },
          body: JSON.stringify({ order: 0 }),
        });
      }
      void fetchItems();
    } catch { /* ignore */ }
    finally { setPinning(null); }
  };

  // ── Auth gate ───────────────────────────────────────────────────────────────
  if (!secret) {
    return (
      <div className="min-h-screen bg-[#07070f] flex items-center justify-center p-4">
        <motion.div initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }}
          className="w-full max-w-sm bg-white/[0.03] border border-white/10 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/20 flex items-center justify-center">
              <Lock className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h1 className="text-white font-bold text-lg">Admin Panel</h1>
              <p className="text-white/30 text-sm">Content Management</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3">
            <input
              type="password" value={secretIn}
              onChange={e => setSecretIn(e.target.value)}
              placeholder="Enter admin secret…"
              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder:text-white/25 focus:outline-none focus:border-purple-500/40 transition-colors"
              autoFocus
            />
            {authErr && (
              <p className="text-red-300 text-sm flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" />{authErr}
              </p>
            )}
            <button type="submit"
              className="w-full py-3 rounded-xl bg-purple-600 text-white font-bold text-sm hover:bg-purple-500 transition-colors">
              Sign In
            </button>
          </form>

          <p className="text-white/20 text-xs mt-4 text-center">
            Set <code className="text-white/30">ADMIN_SECRET</code> in Replit Secrets to enable access.
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07070f] px-4 pt-6 pb-16 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-black text-white">Content Admin</h1>
          <p className="text-white/30 text-sm mt-0.5">Manage global media library</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void fetchItems()}
            className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors">
            <RefreshCw className={cn("w-4 h-4 text-white/50", loading && "animate-spin")} />
          </button>
          <button
            onClick={() => { setEditing(null); setShowAdd(true); }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-bold hover:bg-purple-500 transition-colors">
            <Plus className="w-4 h-4" /> Add Media
          </button>
          <button onClick={() => { setSecret(""); sessionStorage.removeItem(SS_KEY); }}
            className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-red-500/15 hover:border-red-500/20 transition-all">
            <Lock className="w-4 h-4 text-white/30" />
          </button>
        </div>
      </div>

      {/* Stats bar */}
      {data && (
        <div className="flex items-center gap-4 mb-6 p-3 rounded-xl bg-white/[0.03] border border-white/8 text-sm">
          <div className="flex items-center gap-1.5 text-white/40">
            <Film className="w-4 h-4" />
            <span>{data.total} total items</span>
          </div>
          <div className="flex-1" />
          <span className="text-white/20 text-xs">Page {page} of {data.pages || 1}</span>
        </div>
      )}

      {/* Add / Edit form */}
      <AnimatePresence>
        {(showAdd || editing) && (
          <motion.div
            initial={{ opacity:0, y:-8 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-8 }}
            className="mb-6 p-5 rounded-2xl bg-white/[0.03] border border-white/10"
          >
            <h2 className="text-white font-bold text-base mb-4">
              {editing ? "Edit Media" : "Add New Media"}
            </h2>
            <MediaForm
              initial={editing
                ? {
                    id:           editing.id,
                    title:        editing.title,
                    type:         editing.type,
                    videoUrl:     editing.videoUrl,
                    country:      editing.country,
                    language:     editing.language,
                    thumbnailUrl: editing.thumbnailUrl ?? "",
                    description:  editing.description  ?? "",
                    year:         editing.year != null ? String(editing.year) : "",
                    durationSecs: editing.durationSecs != null ? String(editing.durationSecs) : "",
                  }
                : undefined}
              secret={secret}
              onSave={() => { setShowAdd(false); setEditing(null); void fetchItems(); }}
              onCancel={() => { setShowAdd(false); setEditing(null); }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Media table */}
      {loading && !data ? (
        <div className="space-y-3">
          {[1,2,3,4].map(i => (
            <div key={i} className="h-20 rounded-xl bg-white/[0.03] border border-white/8 animate-pulse" />
          ))}
        </div>
      ) : data?.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-24 text-white/20 text-center">
          <Film className="w-12 h-12" />
          <p className="text-base font-semibold text-white/25">No media yet</p>
          <p className="text-sm">Click "Add Media" to get started.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {data?.items.map(item => {
            const ytId  = youtubeId(item.videoUrl);
            const thumb = item.thumbnailUrl ?? (ytId ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg` : null);

            return (
              <motion.div key={item.id} layout
                className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/8 hover:border-white/15 transition-all">
                {/* Thumbnail */}
                <div className="w-20 h-12 rounded-lg bg-white/5 flex-shrink-0 overflow-hidden">
                  {thumb
                    ? <img src={thumb} alt={item.title} className="w-full h-full object-cover" />
                    : <div className="w-full h-full flex items-center justify-center text-white/20">{<Film className="w-5 h-5"/>}</div>}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">{item.title}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-semibold", TYPE_BADGE[item.type])}>
                      {item.type}
                    </span>
                    <span className="text-white/30 text-[11px]">{flagEmoji(item.country)} {item.country}</span>
                    <span className="text-white/25 text-[11px]">{getLangName(item.language)}</span>
                    {item.year && <span className="text-white/20 text-[11px]">{item.year}</span>}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {/* Pin/unpin to homepage Featured Spotlight */}
                  <button
                    onClick={() => handleToggleFeatured(item.id, item.isFeatured)}
                    disabled={pinning === item.id}
                    title={item.isFeatured ? "Unpin from homepage" : "Pin to homepage spotlight"}
                    className={cn(
                      "w-8 h-8 rounded-lg flex items-center justify-center transition-all disabled:opacity-50",
                      item.isFeatured
                        ? "bg-yellow-500/20 border border-yellow-500/30 hover:bg-yellow-500/30"
                        : "bg-white/5 hover:bg-yellow-500/10 hover:border hover:border-yellow-500/20",
                    )}>
                    {pinning === item.id
                      ? <Loader2 className="w-3.5 h-3.5 text-yellow-400 animate-spin" />
                      : <Star className={cn("w-3.5 h-3.5", item.isFeatured ? "text-yellow-400 fill-yellow-400" : "text-white/35")} />}
                  </button>
                  <button
                    onClick={() => openWebView({ url: item.videoUrl, title: item.title, type: "browser" })}
                    className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors">
                    <ExternalLink className="w-3.5 h-3.5 text-white/35" />
                  </button>
                  <button onClick={() => { setEditing(item); setShowAdd(false); }}
                    className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center hover:bg-blue-500/15 hover:border hover:border-blue-500/20 transition-all">
                    <Pencil className="w-3.5 h-3.5 text-white/35 hover:text-blue-300" />
                  </button>
                  <button onClick={() => handleDelete(item.id)} disabled={deleting === item.id}
                    className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center hover:bg-red-500/15 hover:border hover:border-red-500/20 transition-all disabled:opacity-50">
                    {deleting === item.id
                      ? <Loader2 className="w-3.5 h-3.5 text-white/30 animate-spin" />
                      : <Trash2 className="w-3.5 h-3.5 text-white/35" />}
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {(data?.pages ?? 1) > 1 && (
        <div className="flex items-center justify-center gap-3 mt-8">
          <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page===1}
            className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/40 text-sm disabled:opacity-25 hover:bg-white/10 transition-colors">
            Previous
          </button>
          <span className="text-white/30 text-sm">{page} / {data?.pages}</span>
          <button onClick={() => setPage(p => Math.min(data?.pages ?? 1, p+1))} disabled={page===(data?.pages ?? 1)}
            className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/40 text-sm disabled:opacity-25 hover:bg-white/10 transition-colors">
            Next
          </button>
        </div>
      )}
    </div>
  );
}
