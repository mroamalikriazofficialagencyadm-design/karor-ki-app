const BLOCKED_KEYWORDS = new Set([
  "porn", "xxx", "sex", "nude", "naked", "nsfw", "adult", "hentai",
  "erotic", "escort", "cam girl", "onlyfans", "lewd", "strip", "stripping",
  "explicit", "uncensored", "mature content", "18+", "x-rated", "porno",
  "sexual", "nudity", "hot girls", "bikini girls", "lingerie show",
  "ass", "boobs", "breast", "penis", "vagina", "dick", "booty",
  "fuck", "shit", "bitch", "whore", "slut",
  "gambling", "casino", "bet", "slots",
  "drug deal", "drug use", "crack cocaine", "meth",
  "gore", "snuff", "self harm", "suicide method",
  "terrorist", "isis", "al-qaeda", "bomb making",
  "child", "minor", "teen nude", "loli",
]);

const BLOCKED_CATEGORY_IDS = new Set([
  "29",
]);

export function isBlockedTitle(title: string): boolean {
  const lower = title.toLowerCase();
  for (const kw of BLOCKED_KEYWORDS) {
    if (lower.includes(kw)) return true;
  }
  return false;
}

export function isBlockedDescription(description: string): boolean {
  const lower = description.toLowerCase();
  for (const kw of BLOCKED_KEYWORDS) {
    if (lower.includes(kw)) return true;
  }
  return false;
}

export function isBlockedCategory(categoryId: string | null | undefined): boolean {
  if (!categoryId) return false;
  return BLOCKED_CATEGORY_IDS.has(categoryId);
}

export function isSafeVideo(title: string, description: string, categoryId?: string | null): boolean {
  if (isBlockedTitle(title)) return false;
  if (isBlockedDescription(description)) return false;
  if (isBlockedCategory(categoryId)) return false;
  return true;
}
