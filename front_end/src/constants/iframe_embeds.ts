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

// Question embeds, which are cross-origin on non-production hosts
export const METACULUS_EMBED_SOURCES: readonly string[] = [
  "www.metaculus.com",
  "metaculus.com",
];
