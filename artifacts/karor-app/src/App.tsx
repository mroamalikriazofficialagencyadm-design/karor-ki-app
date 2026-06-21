/**
 * App — route definitions with React.lazy() for all pages.
 *
 * Lazy loading splits every page into its own JS chunk.
 * The browser only downloads the current route's code, keeping
 * the initial bundle tiny (< 35 KB gzipped for the shell).
 */
import "@/lib/app-watchdog";
import { lazy, Suspense, useState, useCallback } from "react";
import { SplashScreen } from "@/components/SplashScreen";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdMobProvider } from "@/contexts/AdMobContext";
import { AppOpenAd }    from "@/components/ads/AppOpenAd";
import { AudioProvider }          from "@/contexts/AudioContext";
import { NetworkStatus }    from "@/components/network/NetworkStatus";
import { HelpChatWidget }   from "@/components/support/HelpChatWidget";
import { WebViewProvider }        from "@/context/WebViewContext";
import { AppWebView }             from "@/components/webview/AppWebView";
import { SubscriptionProvider }   from "@/context/SubscriptionContext";
import { AuthProvider, useAuth }  from "@/context/AuthContext";
import { RatingGate }             from "@/components/security/RatingGate";
import { AppLock }                from "@/components/security/AppLock";
import { useAppLock }             from "@/hooks/useAppLock";

// ── Lazy page imports — each becomes a separate chunk ────────────────────────
const Home     = lazy(() => import("@/pages/home"));
const Watch    = lazy(() => import("@/pages/watch"));
const Search   = lazy(() => import("@/pages/search"));
const Browse   = lazy(() => import("@/pages/browse"));
const Reels    = lazy(() => import("@/pages/reels"));
const Live     = lazy(() => import("@/pages/live"));
const LiveWatch = lazy(() => import("@/pages/live-watch"));
const Upload       = lazy(() => import("@/pages/upload"));
const GoLive       = lazy(() => import("@/pages/go-live"));
const Studio       = lazy(() => import("@/pages/studio"));
const Sports       = lazy(() => import("@/pages/sports"));
const SportsWatch  = lazy(() => import("@/pages/sports-watch"));
const FreeTV       = lazy(() => import("@/pages/free-tv"));
const FreeMovies   = lazy(() => import("@/pages/free-movies"));
const Movies       = lazy(() => import("@/pages/movies"));
const Shopping     = lazy(() => import("@/pages/shopping"));
const Education    = lazy(() => import("@/pages/education"));
const Trading      = lazy(() => import("@/pages/trading"));
const Malik        = lazy(() => import("@/pages/malik"));
const Games        = lazy(() => import("@/pages/games"));
const VIP          = lazy(() => import("@/pages/vip"));
const Auth         = lazy(() => import("@/pages/auth"));
const Login        = lazy(() => import("@/pages/login"));
const MediaBrowse  = lazy(() => import("@/pages/media-browse"));
const AdminContent = lazy(() => import("@/pages/admin-content"));
const AdminBots    = lazy(() => import("@/pages/admin-bots"));
const AdminHealth         = lazy(() => import("@/pages/admin-health"));
const AdminWallet         = lazy(() => import("@/pages/admin-wallet"));
const AdminInfrastructure = lazy(() => import("@/pages/admin-infrastructure"));
const AdminBilling        = lazy(() => import("@/pages/admin-billing"));
const Profile      = lazy(() => import("@/pages/profile"));
const Catalog        = lazy(() => import("@/pages/catalog"));
const Legal          = lazy(() => import("@/pages/legal"));
const IndexProgress  = lazy(() => import("@/pages/index-progress"));
const NotFound       = lazy(() => import("@/pages/not-found"));
const SelfHealing    = lazy(() => import("@/pages/self-healing"));
const Market         = lazy(() => import("@/pages/market"));
const Admin          = lazy(() => import("@/pages/admin-god"));
const AdminUsers        = lazy(() => import("@/pages/admin-users"));
const SecuritySettings  = lazy(() => import("@/pages/security-settings"));

// ── TanStack Query — optimised cache + GC settings ───────────────────────────
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus:  false,
      retry:                 1,
      staleTime:             5 * 60 * 1000,   // 5 min — prevents re-fetching on every mount
      gcTime:                10 * 60 * 1000,  // 10 min — keeps cache alive for back-navigation
      refetchOnReconnect:    "always",
      networkMode:           "offlineFirst",  // serve cached data while offline
    },
  },
});

// ── Route-level skeleton — shown during lazy chunk download ──────────────────
function PageSkeleton() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header placeholder */}
      <div className="h-16 border-b border-white/10 bg-background/80 animate-pulse" />
      {/* Content placeholder */}
      <div className="flex-1 container mx-auto px-4 py-8 space-y-4">
        <div className="h-8 w-48 rounded-xl bg-white/5 animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-video rounded-xl bg-white/5 animate-pulse" />
              <div className="h-4 w-full rounded bg-white/5 animate-pulse" />
              <div className="h-3 w-3/4 rounded bg-white/5 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Switch>
        <Route path="/"                component={Home} />
        <Route path="/discover"        component={MediaBrowse} />
        <Route path="/watch/:videoId"  component={Watch} />
        <Route path="/search"          component={Search} />
        <Route path="/browse/:categoryId" component={Browse} />
        <Route path="/reels"           component={Reels} />
        <Route path="/live"            component={Live} />
        <Route path="/live/:channelId" component={LiveWatch} />
        <Route path="/upload"                component={Upload} />
        <Route path="/go-live"               component={GoLive} />
        <Route path="/studio"                component={Studio} />
        <Route path="/sports"                  component={Sports} />
        <Route path="/sports/watch/:channelId" component={SportsWatch} />
        <Route path="/free-tv"               component={FreeTV} />
        <Route path="/free-movies"           component={FreeMovies} />
        <Route path="/movies"                component={Movies} />
        <Route path="/shopping"              component={Shopping} />
        <Route path="/education"             component={Education} />
        <Route path="/trading"               component={Trading} />
        <Route path="/malik"                 component={Malik} />
        <Route path="/games"                 component={Games} />
        <Route path="/vip"                   component={VIP} />
        <Route path="/auth"                  component={Auth} />
        <Route path="/login"                 component={Login} />
        <Route path="/profile"              component={Profile} />
        <Route path="/stream"               component={MediaBrowse} />
        <Route path="/catalog"              component={Catalog} />
        <Route path="/progress"             component={IndexProgress} />
        <Route path="/admin"                component={Admin} />
        <Route path="/admin/users"          component={AdminUsers} />
        <Route path="/admin/content"        component={AdminContent} />
        <Route path="/admin/bots"           component={AdminBots} />
        <Route path="/admin/health"          component={AdminHealth} />
        <Route path="/admin/wallet"          component={AdminWallet} />
        <Route path="/admin/infrastructure" component={AdminInfrastructure} />
        <Route path="/admin/billing"        component={AdminBilling} />
        <Route path="/self-healing"         component={SelfHealing} />
        <Route path="/market"               component={Market} />
        <Route path="/legal"                component={Legal} />
        <Route path="/security"             component={SecuritySettings} />
        <Route                               component={NotFound} />
      </Switch>
    </Suspense>
  );
}

// ── SecurityShell — wraps Router with RatingGate + AppLock ───────────────────
// Must be rendered inside AuthProvider so useAuth() works.
function SecurityShell() {
  const { userId, isGuest } = useAuth();
  const lockState           = useAppLock(isGuest ? null : userId || null);

  return (
    <RatingGate userId={userId || "guest"} isGuest={isGuest}>
      <AppLock lockState={lockState}>
        <Router />
      </AppLock>
    </RatingGate>
  );
}

function App() {
  const [splashDone, setSplashDone] = useState(false);
  const handleSplashDone = useCallback(() => setSplashDone(true), []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Branded splash — overlays everything, auto-dismisses after ~2 s */}
      {!splashDone && <SplashScreen onDone={handleSplashDone} />}

      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <SubscriptionProvider>
            <AuthProvider>
            <WebViewProvider>
              <AdMobProvider>
                <AudioProvider>
                  {/* App Open Ad — shown once per session on cold start */}
                  <AppOpenAd />
                  <SecurityShell />
                </AudioProvider>
              </AdMobProvider>
              {/*
                AppWebView lives outside <Router> so the iframe is NEVER
                unmounted during route changes — session state (scroll,
                video progress, form inputs) is fully preserved when the
                user switches tabs and returns to an open WebView.
              */}
              <AppWebView />
            </WebViewProvider>
            </AuthProvider>
          </SubscriptionProvider>
        </WouterRouter>
        <Toaster />
        <NetworkStatus />
        <HelpChatWidget />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
