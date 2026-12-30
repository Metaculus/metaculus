// Sites user-authored Markdown may embed with <iframe>, as documented on
// /help/markdown/. The Markdown sanitizer, the CSP frame-src and the help page
// all read this list.
//
// An entry is a host, optionally followed by a path prefix ending in "/" for
// sites where only one area is an embed (Google also hosts forms).
export const IFRAME_EMBED_SOURCES: readonly string[] = [
  "afdc.energy.gov",
  "api.eia.gov/v2/embed/",
  "archive.ourworldindata.org",
  "climatechangetracker.org/embedding/",
  "data.worldbank.org",
  "datawrapper.dwcdn.net",
  "docs.google.com/spreadsheets/d/e/",
  "finance.yahoo.com",
  "flo.uri.sh",
  "fred.stlouisfed.org",
  "ourworldindata.org",
  "tradingeconomics.com/embed/",
  "www.eia.gov",
  "www.google.com/maps/",
  "www.npr.org/player/embed/",
];

// The pages of this site that user content can embed
export const METACULUS_EMBED_PATHS: readonly string[] = [
  "/questions/embed/",
  "/experiments/embed/",
];

// The same pages on production, which is cross-origin on other hosts
export const METACULUS_EMBED_SOURCES: readonly string[] = [
  "www.metaculus.com",
  "metaculus.com",
].flatMap((host) => METACULUS_EMBED_PATHS.map((path) => `${host}${path}`));
