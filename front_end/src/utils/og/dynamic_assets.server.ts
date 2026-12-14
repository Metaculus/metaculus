import "server-only";

import { logError } from "@/utils/core/errors";

// Satori asks for these when text has glyphs the bundled fonts lack. Same
// sources next/og uses: Noto from Google Fonts, Twemoji for emoji.
const LANGUAGE_FONTS: Record<string, string> = {
  "ja-JP": "Noto+Sans+JP",
  "ko-KR": "Noto+Sans+KR",
  "zh-CN": "Noto+Sans+SC",
  "zh-TW": "Noto+Sans+TC",
  "zh-HK": "Noto+Sans+HK",
  "th-TH": "Noto+Sans+Thai",
  "bn-IN": "Noto+Sans+Bengali",
  "ar-AR": "Noto+Sans+Arabic",
  "ta-IN": "Noto+Sans+Tamil",
  "ml-IN": "Noto+Sans+Malayalam",
  "he-IL": "Noto+Sans+Hebrew",
  "te-IN": "Noto+Sans+Telugu",
  devanagari: "Noto+Sans+Devanagari",
  kannada: "Noto+Sans+Kannada",
  symbol: "Noto+Sans+Symbols+2",
  math: "Noto+Sans+Math",
  unknown: "Noto+Sans",
};

const TWEMOJI_BASE =
  "https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/";
// Old Safari user agent: makes Google Fonts serve TTF, which satori reads.
const TTF_USER_AGENT =
  "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1";
const FETCH_TIMEOUT_MS = 3000;

type DynamicFont = {
  name: string;
  data: ArrayBuffer;
  weight: 400;
  style: "normal";
  lang?: string;
};

const cache = new Map<string, Promise<string | DynamicFont[]>>();

export function loadDynamicAsset(
  code: string,
  segment: string
): Promise<string | DynamicFont[]> {
  const key = `${code}\u0000${segment}`;
  let entry = cache.get(key);
  if (!entry) {
    entry = load(code, segment).catch((error) => {
      logError(error);
      cache.delete(key);
      return code === "emoji" ? "" : [];
    });
    cache.set(key, entry);
  }
  return entry;
}

async function load(code: string, segment: string) {
  if (code === "emoji") {
    const svg = await fetchText(`${TWEMOJI_BASE}${emojiCode(segment)}.svg`);
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  }

  const fonts: DynamicFont[] = [];
  for (const lang of code.split("|")) {
    const family = LANGUAGE_FONTS[lang];
    if (!family) continue;
    const css = await fetchText(
      `https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(segment)}`,
      { "User-Agent": TTF_USER_AGENT }
    );
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!url?.[1]) continue;
    const response = await fetch(url[1], {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`OG font request failed: ${response.status} ${url[1]}`);
    }
    fonts.push({
      name: `og-fallback-${lang}`,
      data: await response.arrayBuffer(),
      weight: 400,
      style: "normal",
      lang: lang === "unknown" ? undefined : lang,
    });
  }
  return fonts;
}

async function fetchText(url: string, headers?: Record<string, string>) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`OG asset request failed: ${response.status} ${url}`);
  }
  return response.text();
}

// Twemoji file name: code points joined by "-", dropping VS16 unless the
// sequence uses a zero-width joiner.
function emojiCode(segment: string) {
  const text = segment.includes("\u200d")
    ? segment
    : segment.replace(/\ufe0f/g, "");
  return Array.from(text)
    .map((char) => char.codePointAt(0)?.toString(16))
    .filter(Boolean)
    .join("-");
}
