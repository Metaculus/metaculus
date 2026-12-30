import {
  AutoLinkPlugin,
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

const EMAIL_CHAR = /[^<>()[\]\\.,;:\s@"]/;
const EMAIL_DOMAIN =
  /(\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,})/;

// Unquoted emails match from the last character before the `@`; emailMatcher finds the start.
const EMAIL_REGEX = new RegExp(
  `(${EMAIL_CHAR.source}|".{1,62}")@(${EMAIL_DOMAIN.source})`
);

export const toUrl = (text: string) =>
  text.startsWith("http") ? text : `https://${text}`;

const count = (text: string, char: string) => text.split(char).length - 1;

const PROSE_PUNCTUATION = /[.,;:!?]/;

// Trailing punctuation can be part of a bare URL (`…/Martin_Luther_King_Jr.`), so
// it is dropped only along with an unmatched `)`.
function trimUrl(text: string) {
  let unmatched = count(text, ")") - count(text, "(");
  let closed = false;
  let end = text.length;
  for (let i = end; i > 0; i--) {
    const char = text.charAt(i - 1);
    if (char === ")" && unmatched > 0) {
      unmatched--;
      closed = true;
      end = i - 1;
    } else if (!PROSE_PUNCTUATION.test(char)) {
      break;
    } else if (closed) {
      end = i - 1;
    }
  }
  return text.slice(0, end);
}

const urlMatcher: LinkMatcher = (text) => {
  const match = text.matchAll(URL_REGEX).next().value;
  if (!match) return null;
  const url = trimUrl(match[0]);
  return { index: match.index, text: url, url: toUrl(url), length: url.length };
};

const emailMatcher: LinkMatcher = (text) => {
  const match = EMAIL_REGEX.exec(text);
  if (!match) return null;
  let index = match.index;
  if (text.charAt(index) !== '"') {
    while (
      EMAIL_CHAR.test(text.charAt(index - 1)) ||
      (text.charAt(index - 1) === "." &&
        EMAIL_CHAR.test(text.charAt(index - 2)))
    ) {
      index--;
    }
  }
  const email = text.slice(index, match.index + match[0].length);
  return { index, text: email, url: `mailto:${email}`, length: email.length };
};

const MATCHERS = [urlMatcher, emailMatcher];

export const LexicalAutoLinkPlugin: FC = () => {
  return <AutoLinkPlugin matchers={MATCHERS} />;
};
