import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdMobProvider } from "@/contexts/AdMobContext";

import Home from "@/pages/home";
import Watch from "@/pages/watch";
import Search from "@/pages/search";
import Browse from "@/pages/browse";
import Reels from "@/pages/reels";
import Live from "@/pages/live";
import LiveWatch from "@/pages/live-watch";
import Upload from "@/pages/upload";
import GoLive from "@/pages/go-live";
import Studio from "@/pages/studio";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/watch/:videoId" component={Watch} />
      <Route path="/search" component={Search} />
      <Route path="/browse/:categoryId" component={Browse} />
      <Route path="/reels" component={Reels} />
      <Route path="/live" component={Live} />
      <Route path="/live/:channelId" component={LiveWatch} />
      <Route path="/upload" component={Upload} />
      <Route path="/go-live" component={GoLive} />
      <Route path="/studio" component={Studio} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AdMobProvider>
            <Router />
          </AdMobProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
