import type { MdastExtension } from "@mdxeditor/editor";
import * as Mdast from "mdast";

import { toUrl, trimUnmatchedParens, URL_REGEX } from "./AutoLinkPlugin";

const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
const BEFORE_URL = /[(\s.,;]/;
const CLOSING_PAREN = /^[.,;:!?]*\)/;
const AFTER_URL = /^[.,;:!?]*(\)|\s|$)/;

function endsWithClosingParen(raw: string) {
  const text = raw.replace(TRAILING_PUNCTUATION, "");
  return trimUnmatchedParens(text) !== text;
}

// The URL ends before its first `)` without a partner inside it; trailing
// punctuation before that point belongs to the surrounding prose.
function parenthesizedUrl(raw: string) {
  let depth = 0;
  let end = raw.length;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "(") depth++;
    else if (raw[i] === ")" && depth-- === 0) {
      end = i;
      break;
    }
  }
  return raw.slice(0, end).replace(TRAILING_PUNCTUATION, "");
}

function splitText(node: Mdast.Text): Mdast.PhrasingContent[] | null {
  const value = node.value;
  const result: Mdast.PhrasingContent[] = [];
  const regex = new RegExp(URL_REGEX.source, "g");
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    const raw = match[0];
    const start = match.index;
    const before = value[start - 1];
    const isParenthesized =
      before === "(" ||
      endsWithClosingParen(raw) ||
      CLOSING_PAREN.test(value.slice(start + raw.length));
    if (!isParenthesized || (before !== undefined && !BEFORE_URL.test(before)))
      continue;

    const text = parenthesizedUrl(raw);
    const end = start + text.length;
    if (!AFTER_URL.test(value.slice(end))) continue;

    if (start > cursor) {
      result.push({ type: "text", value: value.slice(cursor, start) });
    }
    result.push({
      type: "link",
      url: toUrl(text),
      children: [{ type: "text", value: text }],
    });
    cursor = end;
    regex.lastIndex = end;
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
      children.push(...(splitText(child) ?? [child]));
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
