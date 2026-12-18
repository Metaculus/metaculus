import type { MdastExtension } from "@mdxeditor/editor";
import * as Mdast from "mdast";

import { matchUrls } from "./AutoLinkPlugin";

const SEPARATOR = /[.,;\s]/;

const isBoundary = (char: string | undefined, paren: string) =>
  char === undefined || char === paren || SEPARATOR.test(char);

function splitText(node: Mdast.Text): Mdast.PhrasingContent[] | null {
  const value = node.value;
  const result: Mdast.PhrasingContent[] = [];
  let cursor = 0;

  for (const match of matchUrls(value)) {
    const start = match.index;
    const end = start + match.text.length;
    const before = value[start - 1];
    const after = value[end];
    if (
      (before !== "(" && after !== ")") ||
      !isBoundary(before, "(") ||
      !isBoundary(after, ")")
    ) {
      continue;
    }

    if (start > cursor) {
      result.push({ type: "text", value: value.slice(cursor, start) });
    }
    result.push({
      type: "link",
      url: match.url,
      children: [{ type: "text", value: match.text }],
    });
    cursor = end;
  }

  if (cursor === 0) return null;
  if (cursor < value.length) {
    result.push({ type: "text", value: value.slice(cursor) });
  }
  return result;
}

const isLinkContainer = (node: Mdast.Parent) =>
  node.type === "link" ||
  node.type === "linkReference" ||
  ((node.type === "mdxJsxTextElement" || node.type === "mdxJsxFlowElement") &&
    "name" in node &&
    typeof node.name === "string" &&
    node.name.toLowerCase() === "a");

function linkInChildren(parent: Mdast.Parent) {
  if (isLinkContainer(parent)) return;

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
