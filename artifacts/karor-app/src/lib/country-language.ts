/**
 * Country ↔ Language mapping for 195 countries.
 * Used for auto-detecting language from country selection in the media browser.
 *
 * Sources:
 *   - ISO 3166-1 alpha-2 country codes
 *   - ISO 639-1 language codes (primary official/most-spoken language)
 */

/** ISO 3166-1 alpha-2 → ISO 639-1 language code */
export const COUNTRY_LANG: Record<string, string> = {
  // Americas
  US:"en", CA:"en", MX:"es", BR:"pt", AR:"es", CL:"es", CO:"es", PE:"es",
  VE:"es", EC:"es", BO:"es", PY:"es", UY:"es", GY:"en", SR:"nl",
  CR:"es", PA:"es", GT:"es", BZ:"en", HN:"es", SV:"es", NI:"es",
  CU:"es", DO:"es", HT:"ht", JM:"en", TT:"en", BB:"en", GD:"en",
  DM:"en", LC:"en", VC:"en", AG:"en", KN:"en", BS:"en",
  // Europe
  GB:"en", IE:"en", FR:"fr", DE:"de", ES:"es", IT:"it", PT:"pt",
  NL:"nl", BE:"nl", LU:"lb", CH:"de", AT:"de", LI:"de", MC:"fr",
  SM:"it", VA:"it", AD:"ca", MT:"mt", GR:"el", CY:"el", RO:"ro",
  MD:"ro", BG:"bg", MK:"mk", RS:"sr", ME:"sr", BA:"bs", HR:"hr",
  SI:"sl", SK:"sk", CZ:"cs", PL:"pl", HU:"hu", UA:"uk", BY:"be",
  RU:"ru", LT:"lt", LV:"lv", EE:"et", FI:"fi", SE:"sv", NO:"no",
  DK:"da", IS:"is", AL:"sq", XK:"sq",
  // Caucasus
  AM:"hy", AZ:"az", GE:"ka",
  // Middle East
  TR:"tr", SA:"ar", AE:"ar", IQ:"ar", IR:"fa", JO:"ar", KW:"ar",
  LB:"ar", SY:"ar", YE:"ar", OM:"ar", QA:"ar", BH:"ar", PS:"ar", IL:"he",
  // Central Asia
  KZ:"kk", UZ:"uz", TM:"tk", TJ:"tg", KG:"ky",
  // South Asia
  PK:"ur", IN:"hi", BD:"bn", LK:"si", NP:"ne", AF:"ps", BT:"dz", MV:"dv",
  // East & Southeast Asia
  CN:"zh", TW:"zh", HK:"zh", MO:"zh", JP:"ja", KR:"ko", KP:"ko",
  VN:"vi", TH:"th", ID:"id", MY:"ms", PH:"tl", SG:"en",
  MM:"my", KH:"km", LA:"lo", MN:"mn", BN:"ms", TL:"pt",
  // Africa
  NG:"en", GH:"en", ZA:"en", KE:"sw", TZ:"sw", UG:"en", ET:"am",
  EG:"ar", SD:"ar", LY:"ar", TN:"ar", DZ:"ar", MA:"ar", MR:"ar",
  SO:"so", ER:"ti", DJ:"fr", SS:"en", RW:"rw", BI:"fr", CD:"fr",
  CG:"fr", CM:"fr", CF:"fr", TD:"fr", GA:"fr", GQ:"es", SN:"fr",
  ML:"fr", BF:"fr", NE:"fr", CI:"fr", GN:"fr", TG:"fr", BJ:"fr",
  GM:"en", SL:"en", LR:"en", GW:"pt", CV:"pt", ST:"pt", AO:"pt",
  MZ:"pt", NA:"en", BW:"en", ZW:"en", ZM:"en", MW:"en", LS:"en",
  SZ:"en", MG:"mg", MU:"en", SC:"en", KM:"ar",
  // Oceania
  AU:"en", NZ:"en", PG:"en", FJ:"en", SB:"en", VU:"fr", WS:"sm",
  TO:"to", KI:"en", TV:"en", NR:"en", MH:"en", FM:"en", PW:"en",
};

/** ISO 639-1 code → English language name */
export const LANG_NAMES: Record<string, string> = {
  af:"Afrikaans", am:"Amharic", ar:"Arabic", az:"Azerbaijani", be:"Belarusian",
  bg:"Bulgarian", bn:"Bengali", bs:"Bosnian", ca:"Catalan", cs:"Czech",
  cy:"Welsh", da:"Danish", de:"German", dv:"Dhivehi", dz:"Dzongkha",
  el:"Greek", en:"English", es:"Spanish", et:"Estonian", fa:"Persian",
  fi:"Finnish", fj:"Fijian", fr:"French", ga:"Irish", gl:"Galician",
  he:"Hebrew", hi:"Hindi", hr:"Croatian", ht:"Haitian Creole", hu:"Hungarian",
  hy:"Armenian", id:"Indonesian", is:"Icelandic", it:"Italian", ja:"Japanese",
  ka:"Georgian", kh:"Khmer", kk:"Kazakh", km:"Khmer", ko:"Korean",
  ky:"Kyrgyz", la:"Latin", lb:"Luxembourgish", lo:"Lao", lt:"Lithuanian",
  lv:"Latvian", mg:"Malagasy", mk:"Macedonian", ml:"Malayalam", mn:"Mongolian",
  mr:"Marathi", ms:"Malay", mt:"Maltese", my:"Burmese", ne:"Nepali",
  nl:"Dutch", no:"Norwegian", ps:"Pashto", pt:"Portuguese", ro:"Romanian",
  ru:"Russian", rw:"Kinyarwanda", si:"Sinhala", sk:"Slovak", sl:"Slovenian",
  sm:"Samoan", so:"Somali", sq:"Albanian", sr:"Serbian", sv:"Swedish",
  sw:"Swahili", ta:"Tamil", te:"Telugu", tg:"Tajik", th:"Thai",
  ti:"Tigrinya", tk:"Turkmen", tl:"Filipino", to:"Tongan", tr:"Turkish",
  uk:"Ukrainian", ur:"Urdu", uz:"Uzbek", vi:"Vietnamese",
  zh:"Chinese", zu:"Zulu",
};

/** All 195 country ISO codes, sorted. Used to populate the country dropdown. */
export const ALL_COUNTRY_CODES: string[] = [
  "AF","AL","DZ","AD","AO","AG","AR","AM","AU","AT","AZ",
  "BS","BH","BD","BB","BY","BE","BZ","BJ","BT","BO","BA","BW","BR","BN","BG","BF","BI",
  "CV","KH","CM","CA","CF","TD","CL","CN","CO","KM","CD","CG","CR","HR","CU","CY","CZ",
  "DK","DJ","DM","DO","EC","EG","SV","GQ","ER","EE","SZ","ET",
  "FJ","FI","FR","GA","GM","GE","DE","GH","GR","GD","GT","GN","GW","GY",
  "HT","HN","HU","IS","IN","ID","IR","IQ","IE","IL","IT",
  "JM","JP","JO","KZ","KE","KI","KP","KR","KW","KG",
  "LA","LV","LB","LS","LR","LY","LI","LT","LU","MG","MW","MY","MV","ML","MT",
  "MH","MR","MU","MX","FM","MD","MC","MN","ME","MA","MZ","MM",
  "NA","NR","NP","NL","NZ","NI","NE","NG","MK","NO","OM",
  "PK","PW","PS","PA","PG","PY","PE","PH","PL","PT","QA",
  "RO","RU","RW","KN","LC","VC","WS","SM","ST","SA","SN","RS","SC","SL",
  "SG","SK","SI","SB","SO","ZA","SS","ES","LK","SD","SR","SE","CH","SY",
  "TW","TJ","TZ","TH","TL","TG","TO","TT","TN","TR","TM","TV",
  "UG","UA","AE","GB","US","UY","UZ","VU","VE","VN","VA","XK","YE","ZM","ZW",
];

/** Get language code for a country code. Defaults to "en". */
export function getLangForCountry(countryCode: string): string {
  return COUNTRY_LANG[countryCode.toUpperCase()] ?? "en";
}

/** Get display name of a language code. */
export function getLangName(langCode: string): string {
  return LANG_NAMES[langCode] ?? langCode.toUpperCase();
}

/** Get country flag emoji from ISO code (relies on Regional Indicator trick). */
export function flagEmoji(code: string): string {
  if (!code || code.length !== 2) return "🌐";
  const A = 0x1f1e6, BASE = 65;
  const pts = [A + code.toUpperCase().charCodeAt(0) - BASE, A + code.toUpperCase().charCodeAt(1) - BASE];
  return String.fromCodePoint(...pts);
}

/** Get English country name using Intl.DisplayNames. */
const _dn = typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export function getCountryName(code: string): string {
  try { return _dn?.of(code.toUpperCase()) ?? code; } catch { return code; }
}

/** Sorted list of all countries with their names for dropdowns. */
export const COUNTRY_OPTIONS = ALL_COUNTRY_CODES.map(code => ({
  code,
  name: getCountryName(code),
  flag: flagEmoji(code),
  lang: getLangForCountry(code),
})).sort((a, b) => a.name.localeCompare(b.name));

/** All unique language options derived from COUNTRY_LANG values. */
export const LANGUAGE_OPTIONS = [...new Set(Object.values(COUNTRY_LANG))]
  .map(code => ({ code, name: getLangName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));
