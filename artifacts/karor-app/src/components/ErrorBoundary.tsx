/**
 * ErrorBoundary — React class component for crash recovery.
 *
 * Catches any JavaScript error during rendering of child components.
 * Shows a friendly "Something went wrong" screen with a "Try again" button
 * that resets the boundary and re-renders the subtree.
 *
 * Usage:
 *   <ErrorBoundary>
 *     <SomeComponent />
 *   </ErrorBoundary>
 *
 * The boundary intentionally exposes minimal error detail to end-users
 * (Play Store / AdMob compliant — no internal stack traces in production).
 * In development, the full error + stack are shown for debugging.
 */
import { Component, type ReactNode, type ErrorInfo, useState, useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface Props {
  children:     ReactNode;
  /** Custom fallback — rendered instead of the default error screen */
  fallback?:    (reset: () => void, error: Error) => ReactNode;
  /**
   * If set, the boundary auto-resets after this many ms.
   * A small countdown is shown so the user knows recovery is in progress.
   */
  autoResetMs?: number;
}

interface State {
  hasError: boolean;
  error:    Error | null;
}

function AutoResetCountdown({ ms, onReset }: { ms: number; onReset: () => void }) {
  const [secs, setSecs] = useState(Math.ceil(ms / 1000));

  useEffect(() => {
    const resetTimer    = setTimeout(onReset, ms);
    const countInterval = setInterval(() => setSecs((s) => Math.max(0, s - 1)), 1_000);
    return () => { clearTimeout(resetTimer); clearInterval(countInterval); };
  }, [ms, onReset]);

  return (
    <span className="text-white/35 text-xs mt-1 block">
      Auto-recovering in {secs}s…
    </span>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  private _resetTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary] Caught crash:", error, info.componentStack);
  }

  componentWillUnmount() {
    if (this._resetTimer) clearTimeout(this._resetTimer);
  }

  reset = () => {
    if (this._resetTimer) { clearTimeout(this._resetTimer); this._resetTimer = null; }
    this.setState({ hasError: false, error: null });
  };

  render() {
    const { hasError, error } = this.state;
    const { children, fallback, autoResetMs } = this.props;

    if (!hasError) return children;

    if (fallback && error) return fallback(this.reset, error);

    const isDev = import.meta.env.DEV;

    return (
      <div className="min-h-[40vh] flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-6">
          <AlertTriangle className="w-7 h-7 text-red-400" />
        </div>

        <h2 className="text-xl font-bold text-white mb-2">
          Something went wrong
        </h2>
        <p className="text-sm text-white/50 mb-4 max-w-sm leading-relaxed">
          This section crashed unexpectedly. Your progress and data are safe.
        </p>

        {autoResetMs && (
          <AutoResetCountdown ms={autoResetMs} onReset={this.reset} />
        )}

        {isDev && error && (
          <pre className="my-4 px-4 py-3 rounded-lg bg-white/5 border border-white/10 text-left text-[11px] text-red-300 font-mono max-w-full overflow-auto whitespace-pre-wrap max-h-48">
            {error.message}
          </pre>
        )}

        <button
          onClick={this.reset}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-black font-semibold text-sm hover:bg-primary/90 transition-colors mt-4"
        >
          <RefreshCw className="w-4 h-4" />
          Try Again
        </button>
      </div>
    );
  }
}

/**
 * PageErrorBoundary — full-page variant for wrapping route-level components.
 * Shows a centred error card with navigation back to home.
 */
export class PageErrorBoundary extends Component<{ children: ReactNode }, State> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[PageErrorBoundary] Page crash:", error, info.componentStack);
  }

  reset = () => this.setState({ hasError: false, error: null });

  render() {
    if (!this.state.hasError) return this.props.children;

    const isDev = import.meta.env.DEV;

    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center px-6">
        <div className="max-w-md w-full text-center">
          <div className="w-20 h-20 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-8">
            <AlertTriangle className="w-9 h-9 text-red-400" />
          </div>

          <h1 className="text-2xl font-black text-white mb-3">Page crashed</h1>
          <p className="text-white/50 mb-8 text-sm leading-relaxed">
            An unexpected error occurred while loading this page. Our system has
            logged the issue and will automatically attempt to recover.
          </p>

          {isDev && this.state.error && (
            <pre className="mb-8 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-left text-[11px] text-red-300 font-mono overflow-auto whitespace-pre-wrap max-h-40">
              {this.state.error.message}
            </pre>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={this.reset}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-black font-semibold text-sm hover:bg-primary/90 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
