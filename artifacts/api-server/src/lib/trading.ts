/**
 * Trading & Investment Insights — Data Service
 *
 * Data sources:
 *   • CoinGecko v3 Public API — free, no API key, no user data collected.
 *     Rate limit: ~30 calls/min. We cache at 60s so actual usage is ~1 call/min.
 *   • Static broker referral data — URLs built from env vars at startup.
 *   • Static educational guides — served from memory, no external call.
 *
 * Policy compliance:
 *   • No financial advice offered or implied.
 *   • No user financial data collected, stored, or transmitted.
 *   • Broker links are referral/affiliate deep-links to licensed external platforms.
 *   • All market data is publicly available information.
 *
 * Per AdMob / Google Play Financial Services policy:
 *   • This service is an informational display + broker referral portal only.
 *   • No deposits, withdrawals, or transactions are processed in-app.
 */
import { cache } from "./cache.js";
import { logger } from "./logger.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CoinPrice {
  id:                  string;
  symbol:              string;
  name:                string;
  image:               string;
  current_price:       number;
  market_cap:          number;
  market_cap_rank:     number;
  price_change_24h:    number;
  price_change_pct_24h: number;
  total_volume:        number;
  high_24h:            number;
  low_24h:             number;
  last_updated:        string;
}

export interface TrendingCoin {
  id:     string;
  name:   string;
  symbol: string;
  thumb:  string;
  rank:   number;
  price_btc: number;
}

export interface Broker {
  id:            string;
  name:          string;
  emoji:         string;
  tagline:       string;
  gradient:      [string, string];
  regulated:     string;         // e.g. "CFTC, SEC registered"
  founded:       number;
  users:         string;         // "170M+ users"
  commission:    string;         // affiliate commission description
  affiliateUrl:  string;
  features:      string[];
  markets:       string[];       // ["Crypto", "Futures", "Spot"]
  rating:        number;
}

export interface TradingGuide {
  id:         string;
  title:      string;
  emoji:      string;
  summary:    string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  readTime:   string;
  gradient:   [string, string];
  content:    string;            // HTML string rendered in-app
}

// ── CoinGecko API ─────────────────────────────────────────────────────────────

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const MARKETS_TTL    = 60_000;     // 60 seconds — price data refreshes
const TRENDING_TTL   = 5 * 60_000; // 5 minutes  — trending changes slowly

/** Top 20 coins by market cap with 24h price change */
export async function fetchMarkets(): Promise<CoinPrice[]> {
  const cacheKey = "trading:markets";
  const cached   = cache.get<CoinPrice[]>(cacheKey);
  if (cached) return cached;

  try {
    const url = `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=20&page=1&sparkline=false&price_change_percentage=24h`;
    const res  = await fetch(url, {
      headers: { "Accept": "application/json" },
      signal:  AbortSignal.timeout(8_000),
    });

    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const raw = await res.json() as Record<string, unknown>[];

    const coins: CoinPrice[] = raw.map(c => ({
      id:                   String(c["id"]     ?? ""),
      symbol:               String(c["symbol"] ?? "").toUpperCase(),
      name:                 String(c["name"]   ?? ""),
      image:                String(c["image"]  ?? ""),
      current_price:        Number(c["current_price"]             ?? 0),
      market_cap:           Number(c["market_cap"]                ?? 0),
      market_cap_rank:      Number(c["market_cap_rank"]           ?? 0),
      price_change_24h:     Number(c["price_change_24h"]          ?? 0),
      price_change_pct_24h: Number(c["price_change_percentage_24h"] ?? 0),
      total_volume:         Number(c["total_volume"]              ?? 0),
      high_24h:             Number(c["high_24h"]                  ?? 0),
      low_24h:              Number(c["low_24h"]                   ?? 0),
      last_updated:         String(c["last_updated"]              ?? new Date().toISOString()),
    }));

    cache.set(cacheKey, coins, MARKETS_TTL);
    return coins;
  } catch (err) {
    logger.warn({ err }, "CoinGecko markets fetch failed — returning cached/empty");
    return cache.get<CoinPrice[]>(cacheKey) ?? [];
  }
}

/** CoinGecko trending search (top 7 by search volume in last 24h) */
export async function fetchTrending(): Promise<TrendingCoin[]> {
  const cacheKey = "trading:trending";
  const cached   = cache.get<TrendingCoin[]>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`${COINGECKO_BASE}/search/trending`, {
      headers: { "Accept": "application/json" },
      signal:  AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`CoinGecko trending HTTP ${res.status}`);

    const body = await res.json() as { coins?: { item: Record<string, unknown> }[] };
    const coins: TrendingCoin[] = (body.coins ?? []).map(({ item }) => ({
      id:        String(item["id"]        ?? ""),
      name:      String(item["name"]      ?? ""),
      symbol:    String(item["symbol"]    ?? "").toUpperCase(),
      thumb:     String(item["thumb"]     ?? ""),
      rank:      Number(item["score"]     ?? 0) + 1,
      price_btc: Number(item["price_btc"] ?? 0),
    }));

    cache.set(cacheKey, coins, TRENDING_TTL);
    return coins;
  } catch (err) {
    logger.warn({ err }, "CoinGecko trending fetch failed");
    return cache.get<TrendingCoin[]>(cacheKey) ?? [];
  }
}

// ── Broker Referral Data ──────────────────────────────────────────────────────

function refUrl(platform: string, code: string, fallback: string): string {
  const templates: Record<string, string> = {
    binance:   `https://accounts.binance.com/register?ref=${code}`,
    bybit:     `https://www.bybit.com/invite?affiliate_id=${code}`,
    okx:       `https://www.okx.com/join/${code}`,
    kucoin:    `https://www.kucoin.com/ucenter/signup?rcode=${code}`,
    bitget:    `https://partner.bitget.com/bg/${code}`,
    kraken:    `https://www.kraken.com/sign-up?referral=${code}`,
    mexc:      `https://www.mexc.com/register?inviteCode=${code}`,
    bingx:     `https://bingx.com/invite/${code}`,
    gateio:    `https://www.gate.io/signup/${code}`,
    exness:    `https://one.exnesstrack.org/a/${code}`,
    icmarkets: `https://www.icmarkets.com/?camp=${code}`,
  };
  const env = process.env[`${platform.toUpperCase()}_REF_CODE`] ?? code;
  return templates[platform]?.replace(code, env) ?? fallback;
}

export function getBrokers(): Broker[] {
  return [
    // ── Highest cashback first ──────────────────────────────────────────────
    {
      id:           "mexc",
      name:         "MEXC",
      emoji:        "🔴",
      tagline:      "#1 highest affiliate payout — 70% of all trading fees",
      gradient:     ["#1a0000", "#2a0808"],
      regulated:    "Licensed in Estonia, USA (MSB), Australia (AUSTRAC)",
      founded:      2018,
      users:        "10M+ users",
      commission:   "Up to 70% — highest in crypto",
      affiliateUrl: refUrl("mexc", "KARORAPP", "https://www.mexc.com/register"),
      features:     ["1,700+ Coins", "Futures", "Staking", "P2P", "Trading Bots", "Zero-Fee Spot"],
      markets:      ["Crypto", "Futures", "Spot"],
      rating:       4.6,
    },
    {
      id:           "bitget",
      name:         "Bitget",
      emoji:        "🔷",
      tagline:      "Leading crypto copy trading — up to 60% cashback",
      gradient:     ["#001020", "#001a35"],
      regulated:    "Licensed by MSB (US), CySEC, AUSTRAC",
      founded:      2018,
      users:        "25M+ users",
      commission:   "Up to 60% referral commission",
      affiliateUrl: refUrl("bitget", "KARORAPP", "https://www.bitget.com/register"),
      features:     ["Copy Trading", "Spot", "Futures", "Launchpad", "Staking"],
      markets:      ["Crypto", "Derivatives", "Copy Trading"],
      rating:       4.5,
    },
    {
      id:           "bingx",
      name:         "BingX",
      emoji:        "🟠",
      tagline:      "Social trading platform — earn 50% on every referral",
      gradient:     ["#1a0d00", "#2a1500"],
      regulated:    "Licensed in Canada (MSB), USA, Australia",
      founded:      2018,
      users:        "5M+ users",
      commission:   "Up to 50% affiliate commission",
      affiliateUrl: refUrl("bingx", "KARORAPP", "https://bingx.com/invite/KARORAPP"),
      features:     ["Copy Trading", "Spot", "Perpetual Futures", "Grid Bots", "Earn"],
      markets:      ["Crypto", "Derivatives", "Copy Trading"],
      rating:       4.4,
    },
    {
      id:           "binance",
      name:         "Binance",
      emoji:        "🟡",
      tagline:      "World's #1 crypto exchange by volume",
      gradient:     ["#1a1400", "#2a2000"],
      regulated:    "Licensed in UAE, Bahrain, France & 18+ jurisdictions",
      founded:      2017,
      users:        "170M+ users",
      commission:   "Up to 40% of trading fees",
      affiliateUrl: refUrl("binance", "KARORAPP", "https://accounts.binance.com/register"),
      features:     ["Spot Trading", "Futures", "Staking", "P2P", "NFT", "Launchpad"],
      markets:      ["Crypto", "Futures", "Options"],
      rating:       4.8,
    },
    {
      id:           "okx",
      name:         "OKX",
      emoji:        "⚫",
      tagline:      "Trade crypto & Web3 assets globally — 40% back",
      gradient:     ["#0a0a0a", "#1a1a1a"],
      regulated:    "Licensed in Malta (MFSA), Bahamas, UAE",
      founded:      2017,
      users:        "50M+ users",
      commission:   "Up to 40% commission",
      affiliateUrl: refUrl("okx", "KARORAPP", "https://www.okx.com/join"),
      features:     ["Spot", "Futures", "DeFi", "NFT", "Web3 Wallet"],
      markets:      ["Crypto", "Futures", "DeFi"],
      rating:       4.6,
    },
    {
      id:           "gateio",
      name:         "Gate.io",
      emoji:        "🟤",
      tagline:      "1,700+ coins — earn 40% on every referral trade",
      gradient:     ["#0d1a00", "#182800"],
      regulated:    "Licensed in various jurisdictions",
      founded:      2013,
      users:        "13M+ users",
      commission:   "Up to 40% referral commission",
      affiliateUrl: refUrl("gateio", "KARORAPP", "https://www.gate.io/signup"),
      features:     ["1,700+ Coins", "Futures", "Margin", "Staking", "NFT", "Startup"],
      markets:      ["Crypto", "Futures", "Spot"],
      rating:       4.4,
    },
    {
      id:           "bybit",
      name:         "Bybit",
      emoji:        "🔵",
      tagline:      "Next-gen crypto derivatives exchange",
      gradient:     ["#001a2e", "#002a4a"],
      regulated:    "Licensed in multiple jurisdictions",
      founded:      2018,
      users:        "30M+ users",
      commission:   "Up to 30% referral rewards",
      affiliateUrl: refUrl("bybit", "KAROR2024", "https://www.bybit.com/register"),
      features:     ["Spot", "Derivatives", "Copy Trading", "Earn", "NFT"],
      markets:      ["Crypto", "Derivatives", "Spot"],
      rating:       4.7,
    },
    {
      id:           "kucoin",
      name:         "KuCoin",
      emoji:        "🟢",
      tagline:      "The People's Exchange — 700+ coins",
      gradient:     ["#001a0d", "#002a15"],
      regulated:    "Regulated in various markets",
      founded:      2017,
      users:        "27M+ users",
      commission:   "20% referral commission",
      affiliateUrl: refUrl("kucoin", "KAROR21", "https://www.kucoin.com/ucenter/signup"),
      features:     ["700+ Coins", "Futures", "Lending", "Trading Bots", "P2P"],
      markets:      ["Crypto", "Spot", "Futures"],
      rating:       4.5,
    },
    {
      id:           "kraken",
      name:         "Kraken",
      emoji:        "🟣",
      tagline:      "Trusted US crypto exchange since 2011",
      gradient:     ["#1a0030", "#2a0050"],
      regulated:    "FinCEN registered, FCA (UK), AUSTRAC",
      founded:      2011,
      users:        "10M+ clients",
      commission:   "Referral programme available",
      affiliateUrl: refUrl("kraken", "KARORAPP", "https://www.kraken.com/sign-up"),
      features:     ["Spot", "Futures", "Staking", "OTC", "Bank-level Security"],
      markets:      ["Crypto", "Fiat", "Futures"],
      rating:       4.6,
    },
    // ── Forex & CFD — very high IB/revenue-share commissions ───────────────
    {
      id:           "exness",
      name:         "Exness",
      emoji:        "💹",
      tagline:      "Forex broker — highest IB revenue share in the industry",
      gradient:     ["#002200", "#003300"],
      regulated:    "FCA (UK), CySEC, FSCA, FSA, CBCS licensed",
      founded:      2008,
      users:        "700K+ active traders",
      commission:   "Up to $1,850 CPA or 40% revenue share",
      affiliateUrl: refUrl("exness", "KARORAPP", "https://one.exnesstrack.org/a/KARORAPP"),
      features:     ["Forex", "Metals", "Indices", "Crypto CFD", "Low Spreads", "Instant Withdrawal"],
      markets:      ["Forex", "CFD", "Metals", "Crypto"],
      rating:       4.7,
    },
    {
      id:           "icmarkets",
      name:         "IC Markets",
      emoji:        "🌐",
      tagline:      "Raw spread forex — massive IB rebates per lot traded",
      gradient:     ["#001520", "#002030"],
      regulated:    "ASIC (Australia), CySEC, FSA Seychelles",
      founded:      2007,
      users:        "180K+ active clients",
      commission:   "Up to $6 rebate per lot — unlimited earning",
      affiliateUrl: refUrl("icmarkets", "KARORAPP", "https://www.icmarkets.com/?camp=KARORAPP"),
      features:     ["Raw Spreads", "Forex", "Indices", "Commodities", "Crypto", "MT4/MT5"],
      markets:      ["Forex", "CFD", "Indices", "Crypto"],
      rating:       4.8,
    },
  ];
}

// ── Educational Guides (in-app content — no external call needed) ─────────────

export function getGuides(): TradingGuide[] {
  return [
    {
      id:         "what-is-crypto",
      title:      "What is Cryptocurrency?",
      emoji:      "₿",
      summary:    "Understand blockchain, digital wallets, and why crypto exists.",
      difficulty: "Beginner",
      readTime:   "5 min",
      gradient:   ["#1a0d00", "#2a1800"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#FFD700;font-size:24px;margin-bottom:8px">₿ What is Cryptocurrency?</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Beginner · 5 min read · Karor Ki App Learning Center</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#ffffff;font-size:18px">The Simple Explanation</h2>
<p>Cryptocurrency is <strong style="color:#FFD700">digital money</strong> that exists only online. Unlike regular money (dollars, rupees, euros), no government or bank controls it. It runs on a technology called <strong style="color:#00D4AA">blockchain</strong> — a shared digital ledger that thousands of computers verify simultaneously.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">How Does Blockchain Work?</h2>
<ul style="padding-left:20px">
  <li style="margin-bottom:8px">Every transaction is recorded in a "block"</li>
  <li style="margin-bottom:8px">Each block links to the previous one, forming a "chain"</li>
  <li style="margin-bottom:8px">Thousands of computers (nodes) verify each block independently</li>
  <li style="margin-bottom:8px">Once recorded, a transaction <strong style="color:#00D4AA">cannot be changed or deleted</strong></li>
</ul>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Major Cryptocurrencies</h2>
<div style="background:#ffffff08;border-radius:12px;padding:16px;margin-top:12px">
  <p>🟡 <strong style="color:#FFD700">Bitcoin (BTC)</strong> — The original. Digital gold. Fixed supply of 21 million coins.</p>
  <p>🔷 <strong style="color:#8B5CF6">Ethereum (ETH)</strong> — Programmable blockchain. Powers DeFi & NFTs via smart contracts.</p>
  <p>🟢 <strong style="color:#00D4AA">BNB</strong> — Binance ecosystem token. Used for reduced trading fees.</p>
  <p>⚡ <strong style="color:#9945FF">Solana (SOL)</strong> — Ultra-fast blockchain. 65,000 transactions per second.</p>
</div>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Key Concepts</h2>
<p><strong style="color:#FFD700">Wallet</strong> — Your digital bank account. A public address (like an email) + private key (like a password). Never share your private key.</p>
<p><strong style="color:#FFD700">Exchange</strong> — A marketplace to buy/sell crypto (e.g. Binance, Coinbase, Kraken).</p>
<p><strong style="color:#FFD700">Market Cap</strong> — Total value of all coins in circulation. Price × Supply.</p>
<p><strong style="color:#FFD700">Volatility</strong> — Crypto prices can swing 10-30% in a single day. This creates opportunity — and risk.</p>

<div style="background:#FF4D4D15;border:1px solid #FF4D4D40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#FF8080;font-weight:bold;margin:0 0 8px">⚠️ Risk Disclaimer</p>
  <p style="margin:0;font-size:13px;color:#ff8080cc">Cryptocurrency is highly speculative. Only invest what you can afford to lose completely. This guide is educational only — not financial advice.</p>
</div>
</div>`,
    },
    {
      id:         "risk-management",
      title:      "Risk Management 101",
      emoji:      "🛡️",
      summary:    "Learn position sizing, stop-losses, and how professionals protect capital.",
      difficulty: "Beginner",
      readTime:   "7 min",
      gradient:   ["#001a0d", "#002a15"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#00D4AA;font-size:24px;margin-bottom:8px">🛡️ Risk Management 101</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Beginner · 7 min read · Most important skill in trading</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#ffffff;font-size:18px">The #1 Rule</h2>
<blockquote style="border-left:3px solid #FFD700;padding-left:16px;color:#FFD700;font-size:17px;font-style:italic;margin:0 0 20px">"Rule No. 1: Never lose money. Rule No. 2: Don't forget Rule No. 1." — Warren Buffett</blockquote>
<p>Most beginners focus on profits. Professionals focus on <strong style="color:#00D4AA">not losing</strong>. Here's how.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Position Sizing</h2>
<p>Never put more than <strong style="color:#FFD700">1-5% of your total portfolio</strong> into a single trade. Even if you're 90% confident — a single bad trade won't wipe you out.</p>
<div style="background:#ffffff08;border-radius:12px;padding:16px">
  <p style="color:#00D4AA;font-weight:bold">Example: ₹100,000 portfolio</p>
  <p>Max per trade: ₹1,000–₹5,000 (1-5%)</p>
  <p>Even 10 consecutive losses only cost ₹10,000–₹50,000</p>
</div>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Stop-Loss Orders</h2>
<p>A stop-loss is an automatic order to sell when price drops to a set level. This limits your downside.</p>
<ul style="padding-left:20px">
  <li>Set stop-loss at 3-10% below your entry price</li>
  <li>Never move a stop-loss DOWN (only up, as price rises)</li>
  <li>Always set stop-loss BEFORE you enter a trade</li>
</ul>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">The Risk:Reward Ratio</h2>
<p>Only take trades where potential profit is at least <strong style="color:#FFD700">2× the potential loss</strong> (2:1 ratio). This means you can be wrong 40% of the time and still profit.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Diversification</h2>
<ul style="padding-left:20px">
  <li>Don't put all money in one coin</li>
  <li>Hold a mix: large caps (BTC, ETH) + small caps</li>
  <li>Keep some as stablecoins (USDT, USDC) for buying dips</li>
</ul>

<div style="background:#FF4D4D15;border:1px solid #FF4D4D40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#FF8080;font-weight:bold;margin:0 0 8px">⚠️ This is educational content only</p>
  <p style="margin:0;font-size:13px;color:#ff8080cc">All trading involves risk of significant financial loss. Past performance does not guarantee future results.</p>
</div>
</div>`,
    },
    {
      id:         "reading-charts",
      title:      "Reading Price Charts",
      emoji:      "📊",
      summary:    "Candlestick patterns, support/resistance, RSI, and MACD explained simply.",
      difficulty: "Intermediate",
      readTime:   "10 min",
      gradient:   ["#001a2a", "#00253d"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#60A5FA;font-size:24px;margin-bottom:8px">📊 Reading Price Charts</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Intermediate · 10 min read · Technical Analysis Basics</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#ffffff;font-size:18px">Candlestick Charts</h2>
<p>Every candle represents a time period (1min, 1hr, 1day). It shows 4 prices:</p>
<div style="background:#ffffff08;border-radius:12px;padding:16px;font-family:monospace">
  <p style="color:#FFD700">🟩 Green candle = price went UP</p>
  <p style="margin:0 0 8px">Open | High | Low | Close</p>
  <p style="color:#FF4D4D">🟥 Red candle = price went DOWN</p>
</div>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Support & Resistance</h2>
<p><strong style="color:#00D4AA">Support</strong> — Price level where buyers historically step in. Price tends to bounce up.</p>
<p><strong style="color:#FF4D4D">Resistance</strong> — Price level where sellers appear. Price tends to reverse down.</p>
<p>When resistance breaks → it becomes new support (key concept).</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">RSI (Relative Strength Index)</h2>
<p>Measures if a coin is <strong style="color:#FFD700">overbought</strong> or <strong style="color:#FFD700">oversold</strong>. Ranges 0-100.</p>
<ul style="padding-left:20px">
  <li><strong style="color:#FF4D4D">RSI &gt; 70</strong> — Overbought. May be due for a correction.</li>
  <li><strong style="color:#00D4AA">RSI &lt; 30</strong> — Oversold. Potential buying opportunity.</li>
  <li>RSI 40-60 — Neutral zone.</li>
</ul>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Moving Averages (MA)</h2>
<p>Average price over a period. Shows trend direction.</p>
<ul style="padding-left:20px">
  <li><strong>MA50</strong> — Short-term trend</li>
  <li><strong>MA200</strong> — Long-term trend</li>
  <li><strong style="color:#FFD700">Golden Cross</strong>: MA50 crosses above MA200 → Bullish signal 📈</li>
  <li><strong style="color:#FF4D4D">Death Cross</strong>: MA50 crosses below MA200 → Bearish signal 📉</li>
</ul>

<div style="background:#FF4D4D15;border:1px solid #FF4D4D40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#FF8080;font-weight:bold;margin:0 0 8px">⚠️ Disclaimer</p>
  <p style="margin:0;font-size:13px;color:#ff8080cc">Technical analysis does not guarantee outcomes. Markets can be unpredictable. This is educational content only.</p>
</div>
</div>`,
    },
    {
      id:         "dca-strategy",
      title:      "Dollar-Cost Averaging (DCA)",
      emoji:      "📅",
      summary:    "The safest long-term investment strategy — invest fixed amounts regularly.",
      difficulty: "Beginner",
      readTime:   "5 min",
      gradient:   ["#1a0030", "#2a0050"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#A78BFA;font-size:24px;margin-bottom:8px">📅 Dollar-Cost Averaging</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Beginner · 5 min read · Recommended for new investors</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#ffffff;font-size:18px">What is DCA?</h2>
<p>Dollar-Cost Averaging means investing a <strong style="color:#A78BFA">fixed amount of money at regular intervals</strong> (weekly, monthly) — regardless of what the price is doing.</p>
<p>Instead of trying to "time the market" (which even experts fail at), you just buy consistently.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Why DCA Works</h2>
<div style="background:#ffffff08;border-radius:12px;padding:16px">
  <p style="color:#A78BFA;font-weight:bold">Example: Buying $100 of BTC every month for 6 months</p>
  <p>Month 1: $100 → BTC at $40,000 = 0.0025 BTC</p>
  <p>Month 2: $100 → BTC at $30,000 = 0.0033 BTC</p>
  <p>Month 3: $100 → BTC at $25,000 = 0.0040 BTC</p>
  <p>Month 4: $100 → BTC at $35,000 = 0.0029 BTC</p>
  <p>Month 5: $100 → BTC at $45,000 = 0.0022 BTC</p>
  <p>Month 6: $100 → BTC at $50,000 = 0.0020 BTC</p>
  <p style="color:#00D4AA;font-weight:bold">Total invested: $600 | Average buy price: ~$36,000 | Current value: ~$733</p>
</div>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Key Benefits</h2>
<ul style="padding-left:20px">
  <li>✅ Removes emotion from investing</li>
  <li>✅ No need to time the market</li>
  <li>✅ Lower average purchase price in volatile markets</li>
  <li>✅ Works automatically via exchange recurring buys</li>
  <li>✅ Proven strategy used by institutional investors</li>
</ul>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Setting Up DCA on Exchanges</h2>
<p>All major exchanges (Binance, Bybit, OKX) offer <strong style="color:#A78BFA">recurring buy</strong> features. Set it once and your investment runs on autopilot.</p>

<div style="background:#FF4D4D15;border:1px solid #FF4D4D40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#FF8080;font-weight:bold;margin:0 0 8px">⚠️ Not Financial Advice</p>
  <p style="margin:0;font-size:13px;color:#ff8080cc">DCA reduces risk but does not eliminate it. Crypto markets can remain down for extended periods. Only invest money you don't need.</p>
</div>
</div>`,
    },
    {
      id:         "defi-basics",
      title:      "DeFi & Passive Income",
      emoji:      "🌊",
      summary:    "Staking, yield farming, and liquidity pools — earn while you hold.",
      difficulty: "Intermediate",
      readTime:   "8 min",
      gradient:   ["#001a10", "#002a1a"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#00D4AA;font-size:24px;margin-bottom:8px">🌊 DeFi & Passive Income</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Intermediate · 8 min read · Earn while you hold</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#ffffff;font-size:18px">What is DeFi?</h2>
<p>Decentralized Finance (DeFi) refers to financial services built on blockchain — no banks, no middlemen. You interact directly with smart contracts.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Staking</h2>
<p>Lock your crypto in a network to help validate transactions. In return, earn <strong style="color:#00D4AA">staking rewards</strong> (like interest).</p>
<div style="background:#ffffff08;border-radius:12px;padding:16px">
  <p>ETH staking: ~3-5% annual yield</p>
  <p>SOL staking: ~6-8% annual yield</p>
  <p>ADA staking: ~4-6% annual yield</p>
</div>
<p>Exchanges like Binance and OKX offer <strong>simple staking</strong> — no technical knowledge required.</p>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Yield Farming</h2>
<p>Provide liquidity to decentralized exchanges (like Uniswap) and earn fees from traders who use your pool. Returns can be 10-100%+ APY but carry additional risks:</p>
<ul style="padding-left:20px">
  <li><strong style="color:#FF4D4D">Impermanent Loss</strong> — If prices diverge, you may have less value than just holding</li>
  <li><strong style="color:#FF4D4D">Smart Contract Risk</strong> — Bugs in code can cause total loss</li>
  <li><strong style="color:#FF4D4D">Rug Pull Risk</strong> — New projects may be fraudulent</li>
</ul>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Safe DeFi Strategies for Beginners</h2>
<ul style="padding-left:20px">
  <li>Stake on reputable exchanges (Binance Earn, OKX Earn)</li>
  <li>Use stablecoin yield (USDT/USDC lending): 5-12% with lower volatility risk</li>
  <li>Start with small amounts to understand the process</li>
</ul>

<div style="background:#FF4D4D15;border:1px solid #FF4D4D40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#FF8080;font-weight:bold;margin:0 0 8px">⚠️ High Risk Warning</p>
  <p style="margin:0;font-size:13px;color:#ff8080cc">DeFi protocols are experimental and unregulated. You can lose all your funds to hacks, exploits, or market crashes. This is educational content only — not financial advice.</p>
</div>
</div>`,
    },
    {
      id:         "avoid-scams",
      title:      "How to Avoid Crypto Scams",
      emoji:      "🔒",
      summary:    "Recognize and avoid the 10 most common crypto fraud tactics.",
      difficulty: "Beginner",
      readTime:   "6 min",
      gradient:   ["#1a0a00", "#2a1200"],
      content:    `
<div style="font-family:system-ui,-apple-system,sans-serif;color:#e0e0e0;line-height:1.7;padding:20px;max-width:720px;margin:auto;background:#0a0a12;min-height:100vh">
<h1 style="color:#FF9900;font-size:24px;margin-bottom:8px">🔒 How to Avoid Crypto Scams</h1>
<p style="color:#888;font-size:13px;margin-bottom:24px">Beginner · 6 min read · Essential safety guide</p>
<hr style="border-color:#ffffff15;margin-bottom:24px"/>

<h2 style="color:#FF4D4D;font-size:18px">The 10 Most Common Scams</h2>

<div style="background:#FF4D4D10;border:1px solid #FF4D4D30;border-radius:12px;padding:16px;margin-bottom:12px">
<p style="color:#FF8080;font-weight:bold;margin:0 0 4px">1. 🎁 "Free Crypto" Giveaways</p>
<p style="margin:0;font-size:14px">Elon Musk / celebrity never gives free crypto. If you send 1 BTC to "verify", you lose 1 BTC. Always.</p>
</div>

<div style="background:#FF4D4D10;border:1px solid #FF4D4D30;border-radius:12px;padding:16px;margin-bottom:12px">
<p style="color:#FF8080;font-weight:bold;margin:0 0 4px">2. 📱 Fake Exchange Apps</p>
<p style="margin:0;font-size:14px">Only download from official app stores. Check developer name. Fake Binance apps steal your funds.</p>
</div>

<div style="background:#FF4D4D10;border:1px solid #FF4D4D30;border-radius:12px;padding:16px;margin-bottom:12px">
<p style="color:#FF8080;font-weight:bold;margin:0 0 4px">3. 💬 "Investment Managers" on WhatsApp/Telegram</p>
<p style="margin:0;font-size:14px">No legitimate investment manager cold-contacts you on messaging apps. 100% scam.</p>
</div>

<div style="background:#FF4D4D10;border:1px solid #FF4D4D30;border-radius:12px;padding:16px;margin-bottom:12px">
<p style="color:#FF8080;font-weight:bold;margin:0 0 4px">4. 🔑 Seed Phrase Requests</p>
<p style="margin:0;font-size:14px">NEVER share your 12/24-word seed phrase. Anyone asking for it is stealing your wallet. No exceptions.</p>
</div>

<div style="background:#FF4D4D10;border:1px solid #FF4D4D30;border-radius:12px;padding:16px;margin-bottom:12px">
<p style="color:#FF8080;font-weight:bold;margin:0 0 4px">5. 🚀 "100x Guaranteed" Pump Groups</p>
<p style="margin:0;font-size:14px">These are pump-and-dump schemes. Organizers buy first, pump price to lure you in, then sell and price collapses.</p>
</div>

<h2 style="color:#ffffff;font-size:18px;margin-top:24px">Golden Safety Rules</h2>
<ul style="padding-left:20px">
  <li>✅ Only use exchanges listed in our Brokers section (regulated, verified)</li>
  <li>✅ Enable 2FA on all exchange accounts</li>
  <li>✅ Never connect your wallet to unknown websites</li>
  <li>✅ Verify URLs carefully (binance.com not binance.com.scam.xyz)</li>
  <li>✅ Store large amounts in hardware wallets (Ledger, Trezor)</li>
</ul>

<div style="background:#00D4AA15;border:1px solid #00D4AA40;border-radius:12px;padding:16px;margin-top:24px">
  <p style="color:#00D4AA;font-weight:bold;margin:0 0 8px">✅ You're Safe Using Our App</p>
  <p style="margin:0;font-size:13px;color:#00D4AACC">We only link to verified, regulated platforms. We never ask for your private keys, passwords, or financial data.</p>
</div>
</div>`,
    },
  ];
}
