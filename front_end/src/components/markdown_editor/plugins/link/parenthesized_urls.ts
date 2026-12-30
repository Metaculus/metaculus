import type { MdastExtension } from "@mdxeditor/editor";
import * as Mdast from "mdast";

import { toUrl, URL_PATH_CHAR, URL_START } from "./AutoLinkPlugin";

const PROSE_PUNCTUATION = /[.,;:!?]/;
const BEFORE_URL = /[(\s.,;]/;
const CLOSING_PAREN = /[.,;:!?]*\)/y;
const AFTER_URL = /[.,;:!?]*(\)|\s|$)/y;
const STARTS_WITH_SPACE = /^[.,;:!?]*\s/;

const matchesAt = (regex: RegExp, value: string, index: number) => {
  regex.lastIndex = index;
  return regex.test(value);
};

const trimPunctuation = (value: string, start: number, end: number) => {
  while (end > start && PROSE_PUNCTUATION.test(value.charAt(end - 1))) end--;
  return end;
};

// For every index: the unmatched `)` count from there to the end of the text, and
// the position of the first `)` without a partner after that index.
function scanParens(value: string) {
  const { length } = value;
  const unmatched = new Int32Array(length + 1);
  const closing = new Int32Array(length + 1).fill(length);
  for (let i = length - 1; i >= 0; i--) {
    const char = value[i];
    const next = closing[i + 1] ?? length;
    const total = unmatched[i + 1] ?? 0;
    unmatched[i] = char === ")" ? total + 1 : char === "(" ? total - 1 : total;
    if (char === ")") closing[i] = i;
    else if (char === "(") closing[i] = closing[next + 1] ?? length;
    else closing[i] = next;
  }
  return {
    closingParen: (index: number) => closing[index] ?? length,
    unmatchedBetween: (start: number, end: number) =>
      (unmatched[start] ?? 0) - (unmatched[end] ?? 0),
  };
}

// `endsLine` is false when inline Markdown follows the text, which may have split
// a URL such as `…/__init__.py`.
function splitText(
  node: Mdast.Text,
  endsLine: boolean
): Mdast.PhrasingContent[] | null {
  const value = node.value;
  const result: Mdast.PhrasingContent[] = [];
  // The full URL regex's path would run to the end of a run of adjacent URLs,
  // so match only the start and walk each path once.
  const urlStart = new RegExp(URL_START.source, "g");
  let parens: ReturnType<typeof scanParens> | undefined;
  let cursor = 0;
  let pathEnd = 0;
  let trimmedPathEnd = 0;
  let closedAfterPath = false;
  let endsAtBoundary = false;
  let match: RegExpExecArray | null;

  while ((match = urlStart.exec(value))) {
    const start = match.index;
    if (start >= pathEnd) {
      pathEnd = start + match[0].length;
      while (URL_PATH_CHAR.test(value.charAt(pathEnd))) pathEnd++;
      trimmedPathEnd = trimPunctuation(value, start, pathEnd);
      closedAfterPath = matchesAt(CLOSING_PAREN, value, pathEnd);
      endsAtBoundary =
        (endsLine || pathEnd < value.length) &&
        matchesAt(AFTER_URL, value, trimmedPathEnd);
    }
    parens ??= scanParens(value);

    const before = value[start - 1];
    const startsAtBoundary = before === undefined || BEFORE_URL.test(before);
    const isParenthesized =
      before === "(" ||
      closedAfterPath ||
      (value[trimmedPathEnd - 1] === ")" &&
        parens.unmatchedBetween(start, pathEnd) > 0);
    if (startsAtBoundary && !isParenthesized) {
      // An ordinary bare URL: Lexical links its whole path.
      urlStart.lastIndex = pathEnd;
      continue;
    }

    // The URL ends before its first `)` without a partner inside it; trailing
    // punctuation before that point belongs to the surrounding prose.
    const closingParen = parens.closingParen(start);
    const isClosed = closingParen < pathEnd;
    if (!startsAtBoundary || (!isClosed && !endsAtBoundary)) {
      // The host pattern can run past a `)` into the next URL's start.
      urlStart.lastIndex = start + match[0].search(/[()]|$/);
      continue;
    }

    const end = isClosed
      ? trimPunctuation(value, start, closingParen)
      : trimmedPathEnd;
    const text = value.slice(start, end);
    if (start > cursor) {
      result.push({ type: "text", value: value.slice(cursor, start) });
    }
    result.push({
      type: "link",
      url: toUrl(text),
      children: [{ type: "text", value: text }],
    });
    cursor = end;
    urlStart.lastIndex = end;
  }

  if (cursor === 0) return null;
  if (cursor < value.length) {
    result.push({ type: "text", value: value.slice(cursor) });
  }
  return result;
}

const SKIPPED_HTML_TAGS = new Set(["a", "code", "pre"]);

const isSkippedContainer = (node: Mdast.Parent) =>
  node.type === "link" ||
  node.type === "linkReference" ||
  ((node.type === "mdxJsxTextElement" || node.type === "mdxJsxFlowElement") &&
    "name" in node &&
    typeof node.name === "string" &&
    SKIPPED_HTML_TAGS.has(node.name.toLowerCase()));

const endsUrl = (next: Mdast.RootContent) =>
  next.type === "break" ||
  (next.type === "mdxJsxTextElement" && "name" in next && next.name === "br") ||
  (next.type === "text" && STARTS_WITH_SPACE.test(next.value));

const INLINE_WRAPPERS = new Set([
  "emphasis",
  "strong",
  "delete",
  "mdxJsxTextElement",
]);

// `endsLine` is false for an inline wrapper with more of its line after it.
function linkInChildren(parent: Mdast.Parent, endsLine = true) {
  if (isSkippedContainer(parent)) return;

  const children: Mdast.RootContent[] = [];
  for (const [i, child] of parent.children.entries()) {
    const next = parent.children[i + 1];
    const childEndsLine = next ? endsUrl(next) : endsLine;
    if (child.type === "text") {
      const nodes = splitText(child, childEndsLine) ?? [child];
      for (const node of nodes) children.push(node);
      continue;
    }
    if ("children" in child) {
      linkInChildren(child, !INLINE_WRAPPERS.has(child.type) || childEndsLine);
    }
    children.push(child);
  }
  parent.children = children as Mdast.Parent["children"];
}

export const parenthesizedUrlsFromMarkdown: MdastExtension = {
  transforms: [(tree) => linkInChildren(tree)],
};
