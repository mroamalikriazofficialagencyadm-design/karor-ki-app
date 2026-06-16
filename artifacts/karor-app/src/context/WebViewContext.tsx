/**
 * WebViewContext — Global in-app browser state.
 *
 * Provides a single sliding WebView overlay that:
 *   • Keeps the BottomNav always visible (WebView stops 56px above the bottom)
 *   • Preserves iframe session state (scroll, form state) across tab switches
 *     by keeping the iframe mounted and only hiding it visually
 *   • Supports three modes:
 *       "reader"   — E-book reader (Gutenberg HTML, iframe works great)
 *       "shopping" — In-app product detail + store portal
 *       "browser"  — Generic in-app browser for any URL
 *
 * Usage:
 *   const { openWebView, closeWebView } = useWebView();
 *   openWebView({ url, title, type: "reader" });
 */
import {
  createContext, useContext, useState, useCallback,
  type ReactNode,
} from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WebViewMeta {
  emoji?:       string;
  gradient?:    [string, string];
  price?:       string;
  platform?:    string;
  rating?:      number;
  commission?:  string;
  description?: string;
  tags?:        string[];
  subtitle?:    string;
}

export interface WebViewConfig {
  url:       string;
  title:     string;
  type:      "reader" | "shopping" | "browser";
  meta?:     WebViewMeta;
  /** Used to restore session — same key = same iframe instance preserved */
  sessionKey?: string;
}

interface WebViewState extends WebViewConfig {
  isOpen: boolean;
}

interface WebViewContextValue {
  state:        WebViewState;
  openWebView:  (config: WebViewConfig) => void;
  closeWebView: () => void;
  updateTitle:  (title: string) => void;
}

// ── Context ───────────────────────────────────────────────────────────────────

const CLOSED_STATE: WebViewState = {
  isOpen:  false,
  url:     "",
  title:   "",
  type:    "browser",
};

const WebViewContext = createContext<WebViewContextValue>({
  state:        CLOSED_STATE,
  openWebView:  () => {},
  closeWebView: () => {},
  updateTitle:  () => {},
});

// ── Provider ──────────────────────────────────────────────────────────────────

export function WebViewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WebViewState>(CLOSED_STATE);

  const openWebView = useCallback((config: WebViewConfig) => {
    setState({ ...config, isOpen: true });
  }, []);

  const closeWebView = useCallback(() => {
    setState(prev => ({ ...prev, isOpen: false }));
  }, []);

  const updateTitle = useCallback((title: string) => {
    setState(prev => ({ ...prev, title }));
  }, []);

  return (
    <WebViewContext.Provider value={{ state, openWebView, closeWebView, updateTitle }}>
      {children}
    </WebViewContext.Provider>
  );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useWebView() {
  return useContext(WebViewContext);
}
