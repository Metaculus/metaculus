import {
  AutoLinkPlugin,
  createLinkMatcherWithRegExp,
  LinkMatcher,
} from "@lexical/react/LexicalAutoLinkPlugin.js";
import React, { FC } from "react";

export const URL_START =
  /((https?:\/\/(www\.)?)|(www\.))[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b/;
export const URL_PATH_CHAR = /[-a-zA-Z0-9()@:%_+.~#?&//=]/;

const URL_REGEX = new RegExp(
  `${URL_START.source}(${URL_PATH_CHAR.source}*)`,
  "g"
);

const EMAIL_REGEX =
  /(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))/;

export const toUrl = (text: string) =>
  text.startsWith("http") ? text : `https://${text}`;

const count = (text: string, char: string) => text.split(char).length - 1;

export function trimUnmatchedParens(text: string) {
  let end = text.length;
  let unmatched = count(text, ")") - count(text, "(");
  while (unmatched > 0 && text[end - 1] === ")") {
    end--;
    unmatched--;
  }
  return text.slice(0, end);
}

const urlMatcher: LinkMatcher = (text) => {
  const match = text.matchAll(URL_REGEX).next().value;
  if (!match) return null;
  const url = trimUnmatchedParens(match[0]);
  return { index: match.index, text: url, url: toUrl(url), length: url.length };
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
