import type { MdastExtension } from "@mdxeditor/editor";
import * as Mdast from "mdast";

import { toUrl, URL_PATH_CHAR, URL_START } from "./AutoLinkPlugin";

const PROSE_PUNCTUATION = /[.,;:!?]/;
const BEFORE_URL = /[(\s.,;]/;
const CLOSING_PAREN = /[.,;:!?]*\)/y;
const AFTER_URL = /[.,;:!?]*(\)|\s|$)/y;

const matchesAt = (regex: RegExp, value: string, index: number) => {
  regex.lastIndex = index;
  return regex.test(value);
};

const trimPunctuation = (value: string, start: number, end: number) => {
  while (end > start && PROSE_PUNCTUATION.test(value.charAt(end - 1))) end--;
  return end;
};

function parenBalance(value: string) {
  const balance = new Int32Array(value.length + 1);
  let sum = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === ")") sum++;
    else if (value[i] === "(") sum--;
    balance[i + 1] = sum;
  }
  return balance;
}

// The URL ends before its first `)` without a partner inside it; trailing
// punctuation before that point belongs to the surrounding prose.
function urlEnd(value: string, start: number, pathEnd: number) {
  let depth = 0;
  let end = pathEnd;
  for (let i = start; i < pathEnd; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")" && depth-- === 0) {
      end = i;
      break;
    }
  }
  return trimPunctuation(value, start, end);
}

function splitText(node: Mdast.Text): Mdast.PhrasingContent[] | null {
  const value = node.value;
  const result: Mdast.PhrasingContent[] = [];
  // The full URL regex's path would run to the end of a run of adjacent URLs,
  // so match only the start and walk each path once.
  const urlStart = new RegExp(URL_START.source, "g");
  let balance: Int32Array | undefined;
  let cursor = 0;
  let pathEnd = 0;
  let trimmedPathEnd = 0;
  let closedAfterPath = false;
  let match: RegExpExecArray | null;

  while ((match = urlStart.exec(value))) {
    const start = match.index;
    if (start >= pathEnd) {
      pathEnd = start + match[0].length;
      while (URL_PATH_CHAR.test(value.charAt(pathEnd))) pathEnd++;
      trimmedPathEnd = trimPunctuation(value, start, pathEnd);
      closedAfterPath = matchesAt(CLOSING_PAREN, value, pathEnd);
    }

    const before = value[start - 1];
    const closesInsidePath = () => {
      balance ??= parenBalance(value);
      return (
        value[trimmedPathEnd - 1] === ")" &&
        (balance[pathEnd] ?? 0) - (balance[start] ?? 0) > 0
      );
    };
    const isLinkable =
      (before === undefined || BEFORE_URL.test(before)) &&
      (before === "(" || closedAfterPath || closesInsidePath());
    const end = isLinkable ? urlEnd(value, start, pathEnd) : start;
    if (!isLinkable || !matchesAt(AFTER_URL, value, end)) {
      urlStart.lastIndex = pathEnd;
      continue;
    }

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

function linkInChildren(parent: Mdast.Parent) {
  if (isSkippedContainer(parent)) return;

  const children: Mdast.RootContent[] = [];
  for (const child of parent.children) {
    if (child.type === "text") {
      for (const node of splitText(child) ?? [child]) children.push(node);
      continue;
    }
    if ("children" in child) linkInChildren(child);
    children.push(child);
  }
  parent.children = children as Mdast.Parent["children"];
}

export const parenthesizedUrlsFromMarkdown: MdastExtension = {
  transforms: [(tree) => linkInChildren(tree)],
};
