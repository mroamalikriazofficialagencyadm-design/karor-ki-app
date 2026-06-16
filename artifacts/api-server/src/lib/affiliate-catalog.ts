/**
 * Affiliate Catalog — Curated product listings for the Shopping section.
 *
 * All links are 100% official affiliate network links. Zero web-scraping.
 * Commission model: 1–10% per completed purchase (affiliate attribution window: 24h).
 *
 * Supported networks:
 *   • Amazon Associates  — tag appended to amazon.com search URLs
 *   • AliExpress Portals — aff_platform + aff_trace_key appended
 *   • Daraz Affiliate    — app id appended to daraz search URLs (PK/BD/LK/NP)
 *   • Noon Affiliate     — UAE/KSA market
 *
 * Affiliate IDs are read from environment variables so the owner never
 * needs to edit code — just update env vars and restart.
 *
 * AdMob / Play Store compliance:
 *   • No interstitials triggered by product clicks
 *   • No user data scraped from partner sites
 *   • All redirects use official affiliate network parameters
 *   • FTC-required disclosure included in all API responses
 */

// ── Affiliate ID configuration ────────────────────────────────────────────────

export const AFFILIATE_IDS = {
  /** Amazon Associates tag — get yours at affiliate-program.amazon.com */
  amazon:     process.env.AMAZON_AFFILIATE_TAG      ?? "karorapp-21",
  /** AliExpress affiliate key — get at portals.aliexpress.com */
  aliexpress: process.env.ALIEXPRESS_AFFILIATE_KEY  ?? "",
  /** Daraz affiliate app ID — get at daraz.pk/affiliates */
  daraz:      process.env.DARAZ_AFFILIATE_APP_ID    ?? "",
  /** Noon affiliate source — get at noon.com/affiliates */
  noon:       process.env.NOON_AFFILIATE_SOURCE     ?? "",
};

// ── Types ─────────────────────────────────────────────────────────────────────

export type Platform = "amazon" | "aliexpress" | "daraz" | "noon";

export interface AffiliateProduct {
  id:           string;
  title:        string;
  subtitle:     string;
  priceRange:   string;       // e.g. "$15 – $45"
  originalPrice?: string;     // crossed-out price for deal display
  emoji:        string;       // fallback icon when no image
  gradient:     [string, string]; // card gradient colors
  category:     string;
  platform:     Platform;
  searchQuery:  string;       // appended to platform search URL
  tags:         string[];
  rating:       number;       // 4.0 – 5.0
  reviewCount:  string;       // "2.4k"
  discount:     number;       // 0–100 percent off (0 = no badge)
  commission:   string;       // "Up to 8%"
  badge?:       string;       // "Best Seller" | "Deal of the Day" | "New"
}

export interface AffiliateStore {
  id:          string;
  name:        string;
  emoji:       string;
  tagline:     string;
  commission:  string;
  markets:     string[];
  platform:    Platform;
  gradient:    [string, string];
  totalDeals:  number;
}

export interface ShoppingCategory {
  id:      string;
  label:   string;
  emoji:   string;
  count:   number;
}

// ── Affiliate link builder ────────────────────────────────────────────────────

export function buildAffiliateUrl(platform: Platform, searchQuery: string): string {
  const q = encodeURIComponent(searchQuery.trim());

  switch (platform) {
    case "amazon": {
      const tag = AFFILIATE_IDS.amazon;
      return `https://www.amazon.com/s?k=${q}&tag=${tag}&ref=karorapp`;
    }
    case "aliexpress": {
      const key  = AFFILIATE_IDS.aliexpress;
      const base = `https://www.aliexpress.com/w/wholesale-${searchQuery.replace(/\s+/g, "-")}.html`;
      if (key) return `${base}?aff_platform=portals-promotion&aff_trace_key=${key}&SearchText=${q}`;
      return `${base}?SearchText=${q}`;
    }
    case "daraz": {
      const appId = AFFILIATE_IDS.daraz;
      const base  = `https://www.daraz.pk/catalog/?q=${q}`;
      if (appId) return `${base}&app_id=${appId}&spm=a2a0e.affiliate`;
      return base;
    }
    case "noon": {
      const src  = AFFILIATE_IDS.noon;
      const base = `https://www.noon.com/uae-en/search/?q=${q}`;
      if (src) return `${base}&utm_source=${src}&utm_medium=affiliate`;
      return base;
    }
    default:
      return "#";
  }
}

// ── Partner stores ────────────────────────────────────────────────────────────

export const STORES: AffiliateStore[] = [
  {
    id:         "amazon",
    name:       "Amazon",
    emoji:      "🛒",
    tagline:    "World's largest selection. Ships to 100+ countries.",
    commission: "Up to 10%",
    markets:    ["Global", "US", "UK", "UAE"],
    platform:   "amazon",
    gradient:   ["#FF9900", "#FF6600"],
    totalDeals: 48,
  },
  {
    id:         "aliexpress",
    name:       "AliExpress",
    emoji:      "🌏",
    tagline:    "Factory-direct prices. Millions of products.",
    commission: "Up to 9%",
    markets:    ["Global", "190+ Countries"],
    platform:   "aliexpress",
    gradient:   ["#E62E04", "#FF4500"],
    totalDeals: 36,
  },
  {
    id:         "daraz",
    name:       "Daraz",
    emoji:      "🧡",
    tagline:    "South Asia's #1 marketplace. PK, BD, LK, NP.",
    commission: "Up to 7%",
    markets:    ["Pakistan", "Bangladesh", "Sri Lanka"],
    platform:   "daraz",
    gradient:   ["#F57224", "#E85C00"],
    totalDeals: 24,
  },
  {
    id:         "noon",
    name:       "Noon",
    emoji:      "☀️",
    tagline:    "UAE & Saudi Arabia's favourite shopping destination.",
    commission: "Up to 8%",
    markets:    ["UAE", "Saudi Arabia", "Egypt"],
    platform:   "noon",
    gradient:   ["#FEEE00", "#F5C300"],
    totalDeals: 20,
  },
];

// ── Product catalog ───────────────────────────────────────────────────────────
// Search queries intentionally broad so Amazon attributes any same-session purchase.

export const PRODUCTS: AffiliateProduct[] = [

  // ── Electronics ────────────────────────────────────────────────────────────
  {
    id: "e-001", category: "electronics", platform: "amazon",
    title: "Noise-Cancelling Wireless Headphones",
    subtitle: "40h battery · Premium audio · Foldable",
    priceRange: "$29 – $89", emoji: "🎧",
    gradient: ["#1a1a3e", "#0d0d2b"],
    searchQuery: "wireless noise cancelling headphones bluetooth",
    tags: ["Audio", "Bluetooth", "Travel"], rating: 4.6, reviewCount: "18k",
    discount: 35, commission: "Up to 6%", badge: "Best Seller",
  },
  {
    id: "e-002", category: "electronics", platform: "amazon",
    title: "65W GaN Fast Charger",
    subtitle: "USB-C PD · 3-port · Charges laptop + phone",
    priceRange: "$18 – $42", emoji: "⚡",
    gradient: ["#0f2027", "#203a43"],
    searchQuery: "65W GaN USB-C fast charger PD multi port",
    tags: ["Charging", "USB-C", "Travel"], rating: 4.5, reviewCount: "11k",
    discount: 20, commission: "Up to 5%",
  },
  {
    id: "e-003", category: "electronics", platform: "amazon",
    title: "Smart Fitness Watch",
    subtitle: "Heart rate · SpO2 · Sleep tracking · GPS",
    priceRange: "$35 – $120", emoji: "⌚",
    gradient: ["#141e30", "#243b55"],
    searchQuery: "smart watch fitness tracker heart rate GPS",
    tags: ["Fitness", "Health", "Wearable"], rating: 4.4, reviewCount: "25k",
    discount: 40, commission: "Up to 4%", badge: "Deal",
  },
  {
    id: "e-004", category: "electronics", platform: "aliexpress",
    title: "Portable Bluetooth Speaker",
    subtitle: "360° surround · IPX7 waterproof · 24h playtime",
    priceRange: "$12 – $55", emoji: "🔊",
    gradient: ["#1a0533", "#2d0052"],
    searchQuery: "portable bluetooth speaker waterproof outdoor",
    tags: ["Audio", "Outdoor", "Party"], rating: 4.5, reviewCount: "33k",
    discount: 0, commission: "Up to 9%", badge: "New",
  },
  {
    id: "e-005", category: "electronics", platform: "amazon",
    title: "7-in-1 USB-C Hub",
    subtitle: "4K HDMI · SD card · 100W PD · USB 3.0",
    priceRange: "$22 – $60", emoji: "🔌",
    gradient: ["#0d1b2a", "#1b263b"],
    searchQuery: "USB-C hub 7 in 1 HDMI 4K SD card reader",
    tags: ["Laptop", "Productivity", "Work"], rating: 4.6, reviewCount: "14k",
    discount: 15, commission: "Up to 5%",
  },
  {
    id: "e-006", category: "electronics", platform: "amazon",
    title: "Ring Light with Tripod Stand",
    subtitle: "18\" 3 modes · Phone holder · Adjustable height",
    priceRange: "$20 – $55", emoji: "💡",
    gradient: ["#2d2016", "#4a3520"],
    searchQuery: "ring light with tripod stand phone holder selfie",
    tags: ["Creator", "Photography", "Streaming"], rating: 4.4, reviewCount: "8k",
    discount: 25, commission: "Up to 5%",
  },
  {
    id: "e-007", category: "electronics", platform: "amazon",
    title: "Mechanical Gaming Keyboard",
    subtitle: "RGB backlit · Blue switches · Compact 87-key",
    priceRange: "$35 – $90", emoji: "⌨️",
    gradient: ["#0a0a0a", "#1a0030"],
    searchQuery: "mechanical gaming keyboard RGB backlit TKL",
    tags: ["Gaming", "RGB", "PC"], rating: 4.5, reviewCount: "21k",
    discount: 30, commission: "Up to 4%",
  },
  {
    id: "e-008", category: "electronics", platform: "aliexpress",
    title: "True Wireless Earbuds",
    subtitle: "ANC · 30h total · IPX5 · Low latency gaming",
    priceRange: "$15 – $45", emoji: "🎵",
    gradient: ["#001f3f", "#003366"],
    searchQuery: "TWS earbuds active noise cancelling wireless ANC",
    tags: ["Audio", "Earbuds", "ANC"], rating: 4.3, reviewCount: "42k",
    discount: 45, commission: "Up to 9%", badge: "Hot",
  },
  {
    id: "e-009", category: "electronics", platform: "amazon",
    title: "20000mAh Power Bank",
    subtitle: "65W PD · LCD display · Charge 4 devices",
    priceRange: "$28 – $65", emoji: "🔋",
    gradient: ["#1a2a1a", "#0d1f0d"],
    searchQuery: "20000mAh power bank 65W USB-C fast charging",
    tags: ["Travel", "Charging", "Portable"], rating: 4.6, reviewCount: "19k",
    discount: 20, commission: "Up to 5%",
  },
  {
    id: "e-010", category: "electronics", platform: "amazon",
    title: "Adjustable Laptop Stand",
    subtitle: "Ergonomic · Foldable · Aluminium · 10–17\"",
    priceRange: "$18 – $40", emoji: "💻",
    gradient: ["#2a2a2a", "#1a1a1a"],
    searchQuery: "laptop stand adjustable ergonomic aluminium portable",
    tags: ["Ergonomic", "Work", "Desk"], rating: 4.7, reviewCount: "16k",
    discount: 0, commission: "Up to 5%",
  },

  // ── Fashion ─────────────────────────────────────────────────────────────────
  {
    id: "f-001", category: "fashion", platform: "amazon",
    title: "Men's Casual Fleece Hoodie",
    subtitle: "Pullover · 6 colours · Warm lining · S–3XL",
    priceRange: "$22 – $48", emoji: "🧥",
    gradient: ["#1a0d0d", "#2d1515"],
    searchQuery: "mens casual fleece hoodie pullover warm winter",
    tags: ["Casual", "Winter", "Comfort"], rating: 4.5, reviewCount: "12k",
    discount: 35, commission: "Up to 10%", badge: "Best Seller",
  },
  {
    id: "f-002", category: "fashion", platform: "amazon",
    title: "Women's High-Waist Yoga Pants",
    subtitle: "4-way stretch · Pockets · 25 colours",
    priceRange: "$18 – $38", emoji: "🩱",
    gradient: ["#1a0a2e", "#2d1650"],
    searchQuery: "women high waist yoga pants with pockets stretch",
    tags: ["Yoga", "Fitness", "Comfort"], rating: 4.6, reviewCount: "28k",
    discount: 20, commission: "Up to 10%",
  },
  {
    id: "f-003", category: "fashion", platform: "amazon",
    title: "Men's Running Shoes",
    subtitle: "Lightweight · Non-slip · Breathable mesh",
    priceRange: "$30 – $75", emoji: "👟",
    gradient: ["#0d1f1f", "#152e2e"],
    searchQuery: "men lightweight running shoes breathable athletic",
    tags: ["Running", "Athletic", "Sport"], rating: 4.4, reviewCount: "31k",
    discount: 40, commission: "Up to 10%", badge: "Deal",
  },
  {
    id: "f-004", category: "fashion", platform: "aliexpress",
    title: "Women's Crossbody Bag",
    subtitle: "PU leather · Anti-theft zip · Adjustable strap",
    priceRange: "$12 – $35", emoji: "👜",
    gradient: ["#1f0d00", "#2e1500"],
    searchQuery: "women crossbody bag leather shoulder anti theft",
    tags: ["Bag", "Fashion", "Daily"], rating: 4.3, reviewCount: "15k",
    discount: 50, commission: "Up to 9%", badge: "Hot",
  },
  {
    id: "f-005", category: "fashion", platform: "amazon",
    title: "Men's Stainless Steel Watch",
    subtitle: "Quartz · Date display · 50m water resistant",
    priceRange: "$25 – $80", emoji: "⌚",
    gradient: ["#1a1500", "#2b2200"],
    searchQuery: "mens stainless steel watch quartz date waterproof",
    tags: ["Watch", "Formal", "Gift"], rating: 4.5, reviewCount: "9k",
    discount: 0, commission: "Up to 8%",
  },
  {
    id: "f-006", category: "fashion", platform: "aliexpress",
    title: "UV400 Polarised Sunglasses",
    subtitle: "Unisex · Retro · Anti-glare · Ultra-light",
    priceRange: "$5 – $20", emoji: "🕶️",
    gradient: ["#0d0d00", "#1a1a00"],
    searchQuery: "UV400 polarised sunglasses unisex retro fashion",
    tags: ["Summer", "Outdoor", "Fashion"], rating: 4.4, reviewCount: "55k",
    discount: 60, commission: "Up to 9%", badge: "Best Seller",
  },
  {
    id: "f-007", category: "fashion", platform: "amazon",
    title: "Men's Slim-Fit Chino Pants",
    subtitle: "Stretch · Wrinkle-resistant · Office & casual",
    priceRange: "$28 – $55", emoji: "👖",
    gradient: ["#0d1a0d", "#152b15"],
    searchQuery: "men slim fit chino pants stretch wrinkle resistant",
    tags: ["Office", "Casual", "Smart"], rating: 4.3, reviewCount: "7k",
    discount: 25, commission: "Up to 10%",
  },
  {
    id: "f-008", category: "fashion", platform: "daraz",
    title: "Women's Embroidered Kurti",
    subtitle: "Cotton · Floral design · 8 colours",
    priceRange: "PKR 800 – 2,500", emoji: "👗",
    gradient: ["#1f001f", "#2d002d"],
    searchQuery: "women embroidered kurti cotton traditional",
    tags: ["Traditional", "Ethnic", "Festive"], rating: 4.5, reviewCount: "4k",
    discount: 30, commission: "Up to 7%",
  },

  // ── Daily Deals ──────────────────────────────────────────────────────────────
  {
    id: "d-001", category: "deals", platform: "amazon",
    title: "Air Fryer 5.8-Quart XL",
    subtitle: "1700W · Digital · 8 presets · Dishwasher-safe",
    priceRange: "$49 – $89", originalPrice: "$120",
    emoji: "🍳", gradient: ["#2a1500", "#3d1f00"],
    searchQuery: "air fryer 5.8 quart digital 1700W family size",
    tags: ["Kitchen", "Healthy", "Cooking"], rating: 4.7, reviewCount: "41k",
    discount: 55, commission: "Up to 8%", badge: "Deal of the Day",
  },
  {
    id: "d-002", category: "deals", platform: "amazon",
    title: "Robot Vacuum with Auto-Dock",
    subtitle: "2500Pa · Smart mapping · WiFi app control",
    priceRange: "$89 – $199", originalPrice: "$280",
    emoji: "🤖", gradient: ["#0d0d1f", "#15152e"],
    searchQuery: "robot vacuum cleaner smart mapping wifi auto dock",
    tags: ["Home", "Smart", "Cleaning"], rating: 4.4, reviewCount: "18k",
    discount: 48, commission: "Up to 8%", badge: "Flash Sale",
  },
  {
    id: "d-003", category: "deals", platform: "amazon",
    title: "Premium Coffee Maker",
    subtitle: "12-cup · Programmable · Keep-warm plate",
    priceRange: "$28 – $65", originalPrice: "$90",
    emoji: "☕", gradient: ["#1a0a00", "#2a1000"],
    searchQuery: "drip coffee maker programmable 12 cup keep warm",
    tags: ["Kitchen", "Morning", "Coffee"], rating: 4.6, reviewCount: "33k",
    discount: 42, commission: "Up to 8%", badge: "Best Seller",
  },
  {
    id: "d-004", category: "deals", platform: "amazon",
    title: "Ergonomic Gaming Chair",
    subtitle: "Lumbar support · Reclining 180° · Adjustable armrest",
    priceRange: "$99 – $199", originalPrice: "$250",
    emoji: "🪑", gradient: ["#0d0000", "#1f0000"],
    searchQuery: "ergonomic gaming chair lumbar support reclining",
    tags: ["Gaming", "Office", "Comfort"], rating: 4.3, reviewCount: "22k",
    discount: 50, commission: "Up to 8%", badge: "Limited Time",
  },
  {
    id: "d-005", category: "deals", platform: "aliexpress",
    title: "Electric Spin Scrubber",
    subtitle: "360° rotation · 4 heads · Cordless · IPX7",
    priceRange: "$18 – $45", originalPrice: "$70",
    emoji: "🧹", gradient: ["#001a1a", "#002a2a"],
    searchQuery: "electric spin scrubber brush cordless 360 bathroom",
    tags: ["Cleaning", "Bathroom", "Home"], rating: 4.4, reviewCount: "29k",
    discount: 60, commission: "Up to 9%", badge: "Hot Deal",
  },
  {
    id: "d-006", category: "deals", platform: "amazon",
    title: "Yoga Mat with Carry Strap",
    subtitle: "6mm thick · Non-slip · TPE eco · 72×24\"",
    priceRange: "$18 – $40", originalPrice: "$55",
    emoji: "🧘", gradient: ["#001a00", "#002800"],
    searchQuery: "yoga mat non slip thick TPE eco friendly",
    tags: ["Fitness", "Yoga", "Wellness"], rating: 4.6, reviewCount: "14k",
    discount: 38, commission: "Up to 8%",
  },

  // ── Home & Living ────────────────────────────────────────────────────────────
  {
    id: "h-001", category: "home", platform: "amazon",
    title: "HEPA Air Purifier",
    subtitle: "CADR 250 · 4-stage filter · Quiet sleep mode",
    priceRange: "$55 – $120", emoji: "🌬️",
    gradient: ["#0d1a2a", "#152a3d"],
    searchQuery: "HEPA air purifier home bedroom quiet sleep mode",
    tags: ["Air Quality", "Health", "Bedroom"], rating: 4.5, reviewCount: "11k",
    discount: 25, commission: "Up to 8%",
  },
  {
    id: "h-002", category: "home", platform: "amazon",
    title: "Smart WiFi Plug (4-Pack)",
    subtitle: "Voice control · Schedule · Energy monitor",
    priceRange: "$20 – $45", emoji: "🔌",
    gradient: ["#1a1a00", "#2a2a00"],
    searchQuery: "smart WiFi plug 4 pack voice control schedule",
    tags: ["Smart Home", "Alexa", "Energy"], rating: 4.6, reviewCount: "24k",
    discount: 30, commission: "Up to 8%", badge: "Best Seller",
  },
  {
    id: "h-003", category: "home", platform: "aliexpress",
    title: "Fairy Curtain String Lights",
    subtitle: "3×3m · 300 LEDs · Remote control · 8 modes",
    priceRange: "$8 – $22", emoji: "✨",
    gradient: ["#1a1500", "#2a2000"],
    searchQuery: "fairy curtain string lights LED remote bedroom",
    tags: ["Decor", "Bedroom", "Ambience"], rating: 4.4, reviewCount: "87k",
    discount: 55, commission: "Up to 9%", badge: "Top Seller",
  },
  {
    id: "h-004", category: "home", platform: "amazon",
    title: "Aromatherapy Essential Oil Diffuser",
    subtitle: "500ml · 7 LED colours · Auto-off · Quiet",
    priceRange: "$22 – $50", emoji: "🕯️",
    gradient: ["#1a0d1a", "#2d152d"],
    searchQuery: "aromatherapy essential oil diffuser 500ml LED",
    tags: ["Wellness", "Bedroom", "Relaxation"], rating: 4.6, reviewCount: "18k",
    discount: 20, commission: "Up to 8%",
  },
  {
    id: "h-005", category: "home", platform: "amazon",
    title: "Non-Stick Cookware Set (10-pc)",
    subtitle: "Granite coating · Induction · Oven-safe to 500°F",
    priceRange: "$45 – $90", emoji: "🍳",
    gradient: ["#0d0a00", "#1f1500"],
    searchQuery: "non stick cookware set 10 piece granite induction",
    tags: ["Kitchen", "Cooking", "Gift"], rating: 4.5, reviewCount: "9k",
    discount: 45, commission: "Up to 8%", badge: "Deal",
  },
  {
    id: "h-006", category: "home", platform: "noon",
    title: "Bamboo Cutting Board Set",
    subtitle: "3-piece · Juice groove · Non-slip · Antimicrobial",
    priceRange: "AED 35 – 90", emoji: "🪵",
    gradient: ["#1a1200", "#2a1e00"],
    searchQuery: "bamboo cutting board set juice groove antimicrobial",
    tags: ["Kitchen", "Eco", "Cooking"], rating: 4.4, reviewCount: "6k",
    discount: 0, commission: "Up to 8%",
  },
];

// ── Category catalogue ────────────────────────────────────────────────────────

export const CATEGORIES: ShoppingCategory[] = [
  { id: "all",         label: "All",          emoji: "🛍️", count: PRODUCTS.length },
  { id: "electronics", label: "Electronics",  emoji: "📱", count: PRODUCTS.filter(p => p.category === "electronics").length },
  { id: "fashion",     label: "Fashion",      emoji: "👗", count: PRODUCTS.filter(p => p.category === "fashion").length },
  { id: "deals",       label: "Daily Deals",  emoji: "🏷️", count: PRODUCTS.filter(p => p.category === "deals").length },
  { id: "home",        label: "Home & Living", emoji: "🏠", count: PRODUCTS.filter(p => p.category === "home").length },
];

// ── In-memory click tracker ───────────────────────────────────────────────────

interface ClickLog {
  productId:    string;
  platform:     Platform;
  category:     string;
  timestamp:    Date;
  affiliateUrl: string;
}

const clickLog: ClickLog[] = [];

export function logClick(product: AffiliateProduct, affiliateUrl: string): void {
  clickLog.push({
    productId:    product.id,
    platform:     product.platform,
    category:     product.category,
    timestamp:    new Date(),
    affiliateUrl,
  });
  // Keep last 500 clicks in memory
  if (clickLog.length > 500) clickLog.shift();
}

export function getClickStats() {
  const byPlatform: Record<string, number> = {};
  const byCategory: Record<string, number> = {};

  for (const c of clickLog) {
    byPlatform[c.platform] = (byPlatform[c.platform] ?? 0) + 1;
    byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
  }

  return {
    totalClicks:   clickLog.length,
    byPlatform,
    byCategory,
    last24h:       clickLog.filter(c => Date.now() - c.timestamp.getTime() < 86_400_000).length,
    recentClicks:  clickLog.slice(-10).map(c => ({
      productId:   c.productId,
      platform:    c.platform,
      category:    c.category,
      time:        c.timestamp.toISOString(),
    })),
  };
}
