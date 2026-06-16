import { cache, TTL } from "./cache.js";
import { logger } from "./logger.js";

interface IpApiResponse {
  country: string;
  countryCode: string;
  timezone: string;
  status: string;
}

const LANG_MAP: Record<string, string> = {
  PK: "ur", IN: "hi", US: "en", GB: "en", CA: "en", AU: "en",
  BD: "bn", LK: "si", NP: "ne", AF: "ps", IR: "fa", TR: "tr",
  SA: "ar", EG: "ar", AE: "ar", IQ: "ar", JO: "ar", KW: "ar",
  DE: "de", FR: "fr", ES: "es", IT: "it", PT: "pt", NL: "nl",
  RU: "ru", PL: "pl", UA: "uk", CN: "zh", JP: "ja", KR: "ko",
  TH: "th", VN: "vi", ID: "id", MY: "ms", PH: "tl", NG: "en",
  GH: "en", ZA: "en", KE: "sw", MX: "es", BR: "pt", AR: "es",
  CO: "es", CL: "es", PE: "es",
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
