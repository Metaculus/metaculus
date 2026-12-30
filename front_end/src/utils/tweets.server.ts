import "server-only";
import { htmlToDOM } from "html-react-parser";
import type { TweetEntities } from "react-tweet/api";
import { fetchTweet } from "react-tweet/api";
import { z } from "zod";

import {
  TweetPreview,
  TweetPreviewSegment,
  TweetResponse,
} from "@/types/tweet";

const OEMBED_URL = "https://publish.x.com/oembed";
const FETCH_TIMEOUT_MS = 5000;

// Since late 2010, post IDs contain the time they were created
const SNOWFLAKE_EPOCH_MS = 1288834974657;
const FIRST_SNOWFLAKE_ID = 1e11;

const oembedSchema = z.object({
  author_name: z.string(),
  author_url: z.string(),
  html: z.string(),
});

type DomNode = ReturnType<typeof htmlToDOM>[number];

// In some cases, the Twitter API omits entity arrays instead of returning [] for empty ones
// react-tweet iterates them without a guard, so patch before sending to client.
function fixEntities(entities: Partial<TweetEntities> | undefined) {
  if (!entities) return;
  entities.hashtags ??= [];
  entities.urls ??= [];
  entities.user_mentions ??= [];
  entities.symbols ??= [];
}

function getCreatedAt(id: string): string | null {
  if (Number(id) < FIRST_SNOWFLAKE_ID) return null;
  return new Date(Number(id) / 2 ** 22 + SNOWFLAKE_EPOCH_MS).toISOString();
}

function getChildren(node: DomNode): DomNode[] {
  return "children" in node ? (node.children as DomNode[]) : [];
}

function getText(node: DomNode): string {
  return "data" in node && node.type === "text"
    ? node.data
    : getChildren(node).map(getText).join("");
}

function findParagraph(nodes: DomNode[]): DomNode | undefined {
  for (const node of nodes) {
    if ("name" in node && node.name === "p") return node;
    const paragraph = findParagraph(getChildren(node));
    if (paragraph) return paragraph;
  }
}

function toSegment(node: DomNode): TweetPreviewSegment {
  if (!("attribs" in node)) return { text: getText(node) };
  if (node.name === "br") return { text: "\n" };

  const { href } = node.attribs;
  return href?.startsWith("https://")
    ? { text: getText(node), href }
    : { text: getText(node) };
}

// Reads X's HTML into plain text and links, so none of its markup is rendered
export function parseOembedHtml(html: string): TweetPreviewSegment[] {
  const paragraph = findParagraph(htmlToDOM(html));
  if (!paragraph) return [];

  const segments = getChildren(paragraph)
    .map(toSegment)
    // Links to attached media, which the preview doesn't show
    .filter(({ text }) => !/^pic\.(twitter|x)\.com\//.test(text));

  while (segments.length && !segments.at(-1)?.text.trim()) segments.pop();
  return segments;
}

async function fetchPreview(id: string): Promise<TweetPreview | null> {
  const params = new URLSearchParams({
    url: `https://x.com/i/status/${id}`,
    omit_script: "true",
    dnt: "true",
  });
  const response = await fetch(`${OEMBED_URL}?${params}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`X oEmbed returned ${response.status}`);

  const oembed = oembedSchema.parse(await response.json());
  return {
    authorName: oembed.author_name,
    authorHandle: new URL(oembed.author_url).pathname.replaceAll("/", ""),
    segments: parseOembedHtml(oembed.html),
    createdAt: getCreatedAt(id),
  };
}

/** Returns null when the post doesn't exist, and throws when X can't tell us. */
export async function getTweet(id: string): Promise<TweetResponse | null> {
  try {
    const result = await fetchTweet(id, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (result.notFound || result.tombstone) return null;
    if (result.data) {
      fixEntities(result.data.entities);
      fixEntities(result.data.quoted_tweet?.entities);
      return { data: result.data };
    }
  } catch {
    // X has refused this lookup since 2026-12-18. Kept first, so full tweets
    // return once react-tweet has a fix (vercel/react-tweet#229).
  }

  const preview = await fetchPreview(id);
  return preview && { data: null, preview };
}
