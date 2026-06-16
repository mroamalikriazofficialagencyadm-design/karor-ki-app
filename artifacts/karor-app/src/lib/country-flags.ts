/**
 * Universal country flag & name utilities — covers all 195 UN member states.
 *
 * Flag generation: ISO 3166-1 alpha-2 → Unicode Regional Indicator pair.
 * Works for every valid two-letter country code without any hardcoded map.
 *
 * Country names: Intl.DisplayNames API (built-in modern browsers, no package needed).
 */

/**
 * Convert an ISO 3166-1 alpha-2 code to the corresponding flag emoji.
 * e.g. "PK" → 🇵🇰, "SA" → 🇸🇦, "US" → 🇺🇸
 * Falls back to 🌐 for invalid / unknown codes.
 */
export function getCountryFlag(isoCode: string | null | undefined): string {
  if (!isoCode || isoCode.length !== 2) return "🌐";
  const upper = isoCode.toUpperCase();
  // Regional Indicator A starts at U+1F1E6; 'A' charCode = 65
  const A = 0x1F1E6;
  const BASE = "A".charCodeAt(0);
  const codePoints = [
    A + upper.charCodeAt(0) - BASE,
    A + upper.charCodeAt(1) - BASE,
  ];
  // Validate both chars are A-Z
  if (codePoints.some((p) => p < A || p > A + 25)) return "🌐";
  return String.fromCodePoint(...codePoints);
}

/** Get the English display name for an ISO 3166-1 alpha-2 country code. */
const _displayNames =
  typeof Intl !== "undefined" && Intl.DisplayNames
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function getCountryName(isoCode: string | null | undefined): string {
  if (!isoCode) return "Global";
  try {
    return _displayNames?.of(isoCode.toUpperCase()) ?? isoCode.toUpperCase();
  } catch {
    return isoCode.toUpperCase();
  }
}

/** Convenience: returns "🇵🇰 Pakistan" style label for UI badges. */
export function getCountryLabel(isoCode: string | null | undefined): string {
  const flag = getCountryFlag(isoCode);
  const name = getCountryName(isoCode);
  return `${flag} ${name}`;
}
