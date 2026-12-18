import {
  AutoLinkPlugin,
  createLinkMatcherWithRegExp,
  LinkMatcher,
} from "@lexical/react/LexicalAutoLinkPlugin.js";
import React, { FC } from "react";

const URL_REGEX =
  /((https?:\/\/(www\.)?)|(www\.))[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/g;

const EMAIL_REGEX =
  /(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))/;

const toUrl = (text: string) =>
  text.startsWith("http") ? text : `https://${text}`;

const count = (text: string, char: string) => text.split(char).length - 1;

function trimUnmatchedParens(text: string) {
  let end = text.length;
  let unmatched = count(text, ")") - count(text, "(");
  while (unmatched > 0 && text[end - 1] === ")") {
    end--;
    unmatched--;
  }
  return text.slice(0, end);
}

export type UrlMatch = { index: number; text: string; url: string };

export function* matchUrls(text: string): Generator<UrlMatch> {
  for (const match of text.matchAll(URL_REGEX)) {
    const url = trimUnmatchedParens(match[0]);
    yield { index: match.index, text: url, url: toUrl(url) };
  }
}

const urlMatcher: LinkMatcher = (text) => {
  const match = matchUrls(text).next().value;
  return match ? { ...match, length: match.text.length } : null;
};

const MATCHERS = [
  urlMatcher,
  createLinkMatcherWithRegExp(EMAIL_REGEX, (text) => {
    return `mailto:${text}`;
  }),
];

export const LexicalAutoLinkPlugin: FC = () => {
  return <AutoLinkPlugin matchers={MATCHERS} />;
};
