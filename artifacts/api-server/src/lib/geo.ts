import { cache, TTL } from "./cache.js";
import { logger } from "./logger.js";

interface IpApiResponse {
  country: string;
  countryCode: string;
  timezone: string;
  status: string;
}

/**
 * Full 195-country language map.
 * Primary official / most-spoken language per country.
 * Used to auto-select content language based on IP geolocation.
 */
const LANG_MAP: Record<string, string> = {
  // ── Americas ──────────────────────────────────────────────────────────────
  US: "en", CA: "en", MX: "es", BR: "pt", AR: "es", CL: "es",
  CO: "es", PE: "es", VE: "es", EC: "es", BO: "es", PY: "es",
  UY: "es", GY: "en", SR: "nl", CR: "es", PA: "es", GT: "es",
  BZ: "en", HN: "es", SV: "es", NI: "es", CU: "es", DO: "es",
  HT: "ht", JM: "en", TT: "en", BB: "en", GD: "en", DM: "en",
  LC: "en", VC: "en", AG: "en", KN: "en", BS: "en",

  // ── Europe ────────────────────────────────────────────────────────────────
  GB: "en", IE: "en", FR: "fr", DE: "de", ES: "es", IT: "it",
  PT: "pt", NL: "nl", BE: "nl", LU: "lb", CH: "de", AT: "de",
  LI: "de", MC: "fr", SM: "it", VA: "it", AD: "ca", MT: "mt",
  GR: "el", CY: "el", RO: "ro", MD: "ro", BG: "bg", MK: "mk",
  RS: "sr", ME: "sr", BA: "bs", HR: "hr", SI: "sl", SK: "sk",
  CZ: "cs", PL: "pl", HU: "hu", UA: "uk", BY: "be", RU: "ru",
  LT: "lt", LV: "lv", EE: "et", FI: "fi", SE: "sv", NO: "no",
  DK: "da", IS: "is", AL: "sq", XK: "sq",
  // Caucasus (geographical split)
  AM: "hy", AZ: "az", GE: "ka",

  // ── Middle East & Central Asia ────────────────────────────────────────────
  TR: "tr", SA: "ar", AE: "ar", IQ: "ar", IR: "fa", JO: "ar",
  KW: "ar", LB: "ar", SY: "ar", YE: "ar", OM: "ar", QA: "ar",
  BH: "ar", PS: "ar", IL: "he",
  KZ: "kk", UZ: "uz", TM: "tk", TJ: "tg", KG: "ky",

  // ── South Asia ────────────────────────────────────────────────────────────
  PK: "ur", IN: "hi", BD: "bn", LK: "si", NP: "ne", AF: "ps",
  BT: "dz", MV: "dv",

  // ── East & Southeast Asia ─────────────────────────────────────────────────
  CN: "zh", TW: "zh", HK: "zh", MO: "zh",
  JP: "ja", KR: "ko", KP: "ko",
  VN: "vi", TH: "th", ID: "id", MY: "ms", PH: "tl", SG: "en",
  MM: "my", KH: "km", LA: "lo", MN: "mn", BN: "ms", TL: "pt",

  // ── Africa ────────────────────────────────────────────────────────────────
  NG: "en", GH: "en", ZA: "en", KE: "sw", TZ: "sw", UG: "en",
  ET: "am", EG: "ar", SD: "ar", LY: "ar", TN: "ar", DZ: "ar",
  MA: "ar", MR: "ar", SO: "so", ER: "ti", DJ: "fr", SS: "en",
  RW: "rw", BI: "fr", CD: "fr", CG: "fr", CM: "fr", CF: "fr",
  TD: "fr", GA: "fr", GQ: "es", SN: "fr", ML: "fr", BF: "fr",
  NE: "fr", CI: "fr", GN: "fr", TG: "fr", BJ: "fr", GM: "en",
  SL: "en", LR: "en", GW: "pt", CV: "pt", ST: "pt", AO: "pt",
  MZ: "pt", NA: "en", BW: "en", ZW: "en", ZM: "en", MW: "en",
  LS: "en", SZ: "en", MG: "mg", MU: "en", SC: "en", KM: "ar",

  // ── Oceania ───────────────────────────────────────────────────────────────
  AU: "en", NZ: "en", PG: "en", FJ: "en", SB: "en", VU: "fr",
  WS: "sm", TO: "to", KI: "en", TV: "en", NR: "en",
  MH: "en", FM: "en", PW: "en",
};

export interface RegionInfo {
  countryCode: string;
  countryName: string;
  language: string;
  timezone: string | null;
}

export async function detectRegionFromIp(ip: string): Promise<RegionInfo> {
  const cacheKey = `region:${ip}`;
  const cached = cache.get<RegionInfo>(cacheKey);
  if (cached) return cached;

  try {
    const cleanIp = ip === "::1" || ip === "127.0.0.1" ? "" : ip;
    const url = `http://ip-api.com/json/${cleanIp}?fields=country,countryCode,timezone,status`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`ip-api returned ${res.status}`);

    const data = (await res.json()) as IpApiResponse;

    if (data.status === "success") {
      const region: RegionInfo = {
        countryCode: data.countryCode || "US",
        countryName: data.country || "United States",
        language: LANG_MAP[data.countryCode] || "en",
        timezone: data.timezone || null,
      };
      cache.set(cacheKey, region, TTL.REGION);
      return region;
    }
  } catch (err) {
    logger.warn({ err }, "IP geolocation failed, using default region");
  }

  return { countryCode: "US", countryName: "United States", language: "en", timezone: null };
}
