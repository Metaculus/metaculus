import DOMPurify from "dompurify";
import { remark } from "remark";
import strip from "strip-markdown";

import {
  IFRAME_EMBED_SOURCES,
  METACULUS_EMBED_PATHS,
  METACULUS_EMBED_SOURCES,
} from "@/constants/iframe_embeds";

export function getMarkdownSummary({
  markdown,
  width,
  height,
  charWidth,
  withLinks = true,
}: {
  markdown: string;
  width: number;
  height: number;
  charWidth?: number;
  withLinks?: boolean;
}) {
  const approxCharWidth = charWidth ?? 8;
  const approxLineHeight = 20;
  const charsPerLine = Math.floor(width / approxCharWidth);
  const maxLines = Math.floor(height / approxLineHeight);
  const maxChars = charsPerLine * maxLines;

  const file = remark()
    .use(strip, { keep: withLinks ? ["link"] : [] })
    .processSync(markdown);

  markdown = String(file).split("\n").join(" ");

  let rawLength = 0;
  let result = "";
  const tokens = markdown.match(/(\[.*?\]\(.*?\)|`.*?`|.|\n)/g) || [];

  for (const token of tokens) {
    if (token.startsWith("[") && token.includes("](")) {
      // handle links markdown
      const linkText = token.match(/\[(.*?)\]/)?.[1] || "";
      const linkUrl = token.match(/\((.*?)\)/)?.[1] || "";

      if (rawLength + linkText.length > maxChars) {
        const remainingChars = maxChars - rawLength;
        result += `[${linkText.slice(0, remainingChars)}...](${linkUrl})`;
        break;
      }

      result += token;
      rawLength += linkText.length;
    } else {
      // handle raw text
      if (rawLength + token.length >= maxChars) {
        result += token.slice(0, maxChars - rawLength);
        result += "...";
        break;
      }
      result += token;
      rawLength += token.length;
    }
  }

  result = result.trimEnd();
  return result;
}

export function stripMarkdown(markdown: string): string {
  return String(remark().use(strip).processSync(markdown)).trim();
}

export function estimateReadingTime(markdown: string) {
  const words = markdown.split(/\s+/).length;
  const wordsPerMinute = 225;
  return Math.ceil(words / wordsPerMinute);
}

// Names match EMBEDDED_QUESTION_COMPONENT_NAME and EMBEDDED_TWITTER_COMPONENT_NAME
const EMBEDDED_QUESTION_REGEX =
  /<EmbeddedQuestion\s+id=(?:\{(\d+)\}|["'](\d+)["'])\s*\/>/g;
const TWEET_REGEX = /<Tweet\s+id=(?:\{(\d+)\}|["'](\d+)["'])\s*\/>/g;

export function replaceEmbedsWithLinks(
  markdown: string,
  origin: string
): string {
  return markdown
    .replace(EMBEDDED_QUESTION_REGEX, (_match, braced, quoted) =>
      new URL(`/questions/${braced ?? quoted}/`, origin).toString()
    )
    .replace(
      TWEET_REGEX,
      (_match, braced, quoted) => `https://x.com/i/status/${braced ?? quoted}`
    );
}

const SANITIZE_ADD_ATTR = [
  /**
   * Attribute-driven toggle
   */
  "toggle-details",
  "ng-show",

  /**
   * Iframe attributes
   */
  "src",
  "loading",
  "style",
  "width",
  "height",
  "frameborder",
  "allowfullscreen",
  "scrolling",

  /**
   * Link attributes
   */
  "target",
  "rel",
];

// Tags MDXEditor may turn into live DOM elements (subset of its `htmlTags`)
export const SAFE_EDITOR_HTML_TAGS: ReadonlySet<string> = new Set(
  "a abbr address article aside audio b bdi bdo blockquote br caption cite code col colgroup data dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i iframe ins kbd li main mark meter nav ol p picture pre progress q rp rt ruby s samp section small source span strong sub summary sup table tbody td tfoot th thead time tr track u ul var video wbr".split(
    " "
  )
);

function matchesEmbedSource(url: URL, source: string): boolean {
  const slash = source.indexOf("/");
  if (slash === -1) {
    return url.host === source;
  }

  return (
    url.host === source.slice(0, slash) &&
    url.pathname.startsWith(source.slice(slash))
  );
}

/**
 * Whether user-authored Markdown may load this URL in an <iframe>: this site's
 * embed pages and the documented list of embeddable sites.
 */
export function isAllowedIframeSrc(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src, window.location.origin);
  } catch {
    return false;
  }

  if (url.origin === window.location.origin) {
    return METACULUS_EMBED_PATHS.some((path) => url.pathname.startsWith(path));
  }

  return (
    url.protocol === "https:" &&
    [...METACULUS_EMBED_SOURCES, ...IFRAME_EMBED_SOURCES].some((source) =>
      matchesEmbedSource(url, source)
    )
  );
}

// What this site's embed code (embed_modal.tsx) and existing posts use
const FRAME_STYLE_PROPERTY_REGEX =
  /^(?:(?:min-|max-)?(?:width|height)|border(?:-[a-z-]+)?|overflow(?:-[xy])?)$/;

export function isSafeFrameStyle(style: string): boolean {
  const probe = document.createElement("span");
  probe.setAttribute("style", style);

  return Array.from(probe.style).every((property) =>
    FRAME_STYLE_PROPERTY_REGEX.test(property)
  );
}

// Our own wrapper around tweet previews, which passes through the same filter
export const TWEETS_WRAPPER_CLASS = "tweets-wrapper";

// Restrictions on user-authored HTML that DOMPurify's own attribute check does
// not make. Not applied by sanitizeHtmlContent, which also cleans HTML written
// by project admins (tournament descriptions).
function isAllowedByEmbedPolicy(
  tag: string,
  name: string,
  value: string
): boolean {
  if (tag === "iframe" && name === "src") {
    return isAllowedIframeSrc(value);
  }

  // Embeds don't use it
  if (tag === "iframe" && name === "name") {
    return false;
  }

  if (name === "style") {
    return tag === "iframe" && isSafeFrameStyle(value);
  }

  if (name === "class") {
    return value === TWEETS_WRAPPER_CLASS;
  }

  return true;
}

let attributePurifier: ReturnType<typeof DOMPurify> | null = null;

export function isSafeHtmlAttribute(
  tag: string,
  name: string,
  value: string
): boolean {
  // Separate instance: setConfig would otherwise override per-call configs
  if (!attributePurifier) {
    attributePurifier = DOMPurify(window);
    attributePurifier.setConfig({
      ADD_TAGS: ["iframe"],
      ADD_ATTR: SANITIZE_ADD_ATTR,
    });
  }
  return (
    attributePurifier.isValidAttribute(
      tag.toLowerCase(),
      name.toLowerCase(),
      value
    ) && isAllowedByEmbedPolicy(tag.toLowerCase(), name.toLowerCase(), value)
  );
}

const FORM_TAGS = ["form", "input", "button", "select", "textarea"];

let contentPurifier: ReturnType<typeof DOMPurify> | null = null;

function getContentPurifier() {
  // Separate instance: hooks apply to every call on the instance they're added to
  if (!contentPurifier) {
    contentPurifier = DOMPurify(window);
    // Set on the parsed node, so DOMPurify's output is never edited
    contentPurifier.addHook("afterSanitizeAttributes", (node) => {
      if (
        node.nodeName.toLowerCase() === "a" &&
        node.getAttribute("target")?.toLowerCase() === "_blank" &&
        !node.hasAttribute("rel")
      ) {
        node.setAttribute("rel", "noopener noreferrer");
      }
    });
  }
  return contentPurifier;
}

export function sanitizeHtmlContent(
  content: string,
  options?: { allowStyleTag?: boolean; allowFormTags?: boolean }
): string {
  // DOMPurify doesn't allow self-closing tags for mXSS protection
  // Our DB includes a bunch of self-closing tags for iframes, so pre-process text to expected HTML format
  const iframeRegex = /<iframe\s((?:(?!<iframe\s)[^>])*)\/>/g;
  const processedContent = content.replace(iframeRegex, (match, attributes) => {
    return `<iframe ${attributes.trim()}></iframe>`;
  });

  const addTags = ["iframe"];
  if (options?.allowStyleTag) {
    addTags.push("style");
  }

  return getContentPurifier().sanitize(processedContent, {
    ADD_TAGS: addTags,
    // FORCE_BODY prevents DOMPurify from stripping <style> tags at the beginning of HTML
    FORCE_BODY: options?.allowStyleTag,
    ADD_ATTR: SANITIZE_ADD_ATTR,
    FORBID_TAGS: options?.allowFormTags ? [] : FORM_TAGS,
    FORBID_ATTR: ["form", "formaction"],
  });
}
