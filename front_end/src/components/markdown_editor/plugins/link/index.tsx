import { AutoLinkNode, LinkNode } from "@lexical/link";
import { LinkPlugin as LexicalLinkPlugin } from "@lexical/react/LexicalLinkPlugin.js";
import {
  addActivePlugin$,
  addComposerChild$,
  addExportVisitor$,
  addImportVisitor$,
  addNestedEditorChild$,
  addTableCellEditorChild$,
  addLexicalNode$,
  addMdastExtension$,
  realmPlugin,
} from "@mdxeditor/editor";
import { Cell } from "@mdxeditor/gurx";
import React from "react";

import { LexicalAutoLinkPlugin } from "./AutoLinkPlugin";
import { LexicalLinkVisitor } from "./LexicalLinkVisitor";
import { createMdastLinkVisitor } from "./MdastLinkVisitor";
import { parenthesizedUrlsFromMarkdown } from "./parenthesized_urls";

/**
 * Holds whether the auto-linking of URLs and email addresses is disabled.
 * @group Links
 */
export const disableAutoLink$ = Cell(false);

/**
 * A plugin that adds support for links in the editor.
 * @group Links
 */
export const linkPlugin = realmPlugin<{
  /**
   * An optional function to validate the URL of a link.
   * By default, no validation is performed.
   */
  validateUrl?: React.ComponentProps<typeof LexicalLinkPlugin>["validateUrl"];
  /**
   * Whether to disable the auto-linking of URLs and email addresses.
   * @default false
   */
  disableAutoLink?: boolean;
  /**
   * Force adding rel="ugc" to all links to not reward the spam accounts that post ads on our platform.
   * @default false
   */
  withUgcLinks?: boolean;
  /**
   * Link bare URLs wrapped in or touching parentheses at import, which the
   * Lexical auto-link plugin rejects. Read mode only, so stored Markdown is not rewritten.
   * @default false
   */
  linkParenthesizedUrls?: boolean;
}>({
  init(realm, params) {
    const disableAutoLink = Boolean(params?.disableAutoLink);
    const linkPluginProps = params?.validateUrl
      ? { validateUrl: params.validateUrl }
      : {};
    const withUgcLinks = Boolean(params?.withUgcLinks);

    const MdastLinkVisitor = createMdastLinkVisitor(withUgcLinks);
    const LinkPlugins = () => (
      <>
        <LexicalLinkPlugin {...linkPluginProps} />
        {disableAutoLink ? null : <LexicalAutoLinkPlugin />}
      </>
    );

    realm.pubIn({
      [addActivePlugin$]: "link",
      [addImportVisitor$]: MdastLinkVisitor,
      [addLexicalNode$]: [LinkNode, AutoLinkNode],
      [addExportVisitor$]: LexicalLinkVisitor,
      [disableAutoLink$]: disableAutoLink,
      [addComposerChild$]: LinkPlugins,
      [addNestedEditorChild$]: LinkPlugins,
      [addTableCellEditorChild$]: LinkPlugins,
    });
    if (params?.linkParenthesizedUrls) {
      realm.pub(addMdastExtension$, parenthesizedUrlsFromMarkdown);
    }
  },
});
