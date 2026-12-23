import "@mdxeditor/editor/style.css";
import "./editor.css";
import "./plugins/read_only_image";
import {
  CodeBlockEditorDescriptor,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  imagePlugin,
  JsxComponentDescriptor,
  jsxPlugin,
  linkDialogPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  MDXEditor,
  MDXEditorMethods,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  useCellValue,
} from "@mdxeditor/editor";
import { BeautifulMentionsTheme } from "lexical-beautiful-mentions";
import { useTranslations } from "next-intl";
import { Highlight, themes as prismThemes } from "prism-react-renderer";
import {
  FC,
  ForwardedRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import toast from "react-hot-toast";
import { mergeRefs } from "react-merge-refs";

import { uploadImage } from "@/app/(main)/questions/actions";
import useAppTheme from "@/hooks/use_app_theme";
import useConfirmPageLeave from "@/hooks/use_confirm_page_leave";
import { useDebouncedCallback } from "@/hooks/use_debounce";
import { ProjectPermissions } from "@/types/post";
import cn from "@/utils/core/cn";

import EditorToolbar from "./editor_toolbar";
import { embeddedQuestionDescriptor } from "./embedded_question";
import { tweetDescriptor } from "./embedded_twitter";
import { processMarkdown, processMarkdownForDisplay } from "./helpers";
import { codeFenceShortcutPlugin } from "./plugins/code/code_fence_shortcut";
import {
  CANONICAL_TO_LABEL,
  CANONICAL_TO_PRISM,
  normalizeLang,
} from "./plugins/code/languages";
import { equationPlugin } from "./plugins/equation";
import { errorRecoveryPlugin } from "./plugins/error_recovery_plugin";
import { linkPlugin } from "./plugins/link";
import {
  decodeLiteralEntities,
  literalEntitiesPlugin,
  literalEntityDecoding$,
} from "./plugins/literal_entities";
import { mentionsPlugin } from "./plugins/mentions";
import { safeHtmlPlugin } from "./plugins/safe_html";
import { trimTrailingParagraphPlugin } from "./plugins/trim_trailing_plugin";

type EditorMode = "write" | "read";

const beautifulMentionsTheme: BeautifulMentionsTheme = {
  "@": "block rounded",
  "@Focused": "ring-2 ring-offset-1 ring-blue-500 dark:ring-blue-500-dark",
};

const PrismCodeBlock: FC<{ code?: string; language?: string }> = ({
  code,
  language,
}) => {
  const { theme } = useAppTheme();
  const prismTheme =
    theme === "dark" ? prismThemes.dracula : prismThemes.github;
  const entityDecoding = useCellValue(literalEntityDecoding$);

  const raw = (language as string | undefined) ?? "ts";
  const normalizedLang = normalizeLang(raw);
  const source = entityDecoding
    ? decodeLiteralEntities(code ?? "", entityDecoding)
    : (code ?? "");
  const codeTrimmed = source.replace(/^\n+|\n+$/g, "");

  // Handle plain text without syntax highlighting
  if (normalizedLang === "text") {
    return (
      <div className="my-4 w-full min-w-0 max-w-full">
        <pre className="w-full max-w-full overflow-x-auto rounded border border-gray-300 bg-gray-100 p-3 dark:border-gray-300-dark dark:bg-gray-100-dark">
          {codeTrimmed}
        </pre>
      </div>
    );
  }

  const prismLang = CANONICAL_TO_PRISM[normalizedLang] ?? "tsx";

  return (
    <div className="my-4 w-full min-w-0 max-w-full">
      <Highlight
        key={theme}
        theme={prismTheme}
        code={codeTrimmed}
        language={prismLang}
      >
        {({ className, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={`${className} w-full max-w-full overflow-x-auto rounded border border-gray-300 bg-gray-100 p-3 dark:border-gray-300-dark dark:bg-gray-100-dark`}
          >
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
};

const PrismCodeBlockDescriptor: CodeBlockEditorDescriptor = {
  match: () => true,
  priority: 0,
  Editor: PrismCodeBlock,
};

export type MarkdownEditorProps = {
  markdown: string;
  mode?: EditorMode;
  onChange?: (markdown: string) => void;
  onBlur?: (event: FocusEvent) => void;
  withUserMentions?: boolean;
  userPermission?: ProjectPermissions;
  contentEditableClassName?: string;
  shouldConfirmLeave?: boolean;
  withUgcLinks?: boolean;
  className?: string;
  initialMention?: string;
  withTwitterPreview?: boolean;
  withCodeBlocks?: boolean;
};

/**
 * This component should never be imported directly. Instead, use the instance from index file, which disables SSR
 * For more info see: https://mdxeditor.dev/editor/docs/getting-started
 */
const InitializedMarkdownEditor: FC<
  { forwardedRef?: ForwardedRef<MDXEditorMethods> | null } & MarkdownEditorProps
> = ({
  forwardedRef,
  markdown,
  mode = "read",
  onChange,
  onBlur,
  withUserMentions,
  userPermission,
  contentEditableClassName,
  className,
  shouldConfirmLeave = false,
  withUgcLinks,
  initialMention,
  withTwitterPreview = false,
  withCodeBlocks = false,
}) => {
  const { theme } = useAppTheme();
  const t = useTranslations();
  const [errorMarkdown, setErrorMarkdown] = useState<string | null>(null);

  const editorRef = useRef<MDXEditorMethods>(null);

  useConfirmPageLeave(shouldConfirmLeave, false);

  // Transform MathJax syntax to JSX embeds to properly utilise the MarkJax renderer
  const { markdown: formattedMarkdown, legacyEntityDecoding } = useMemo(
    () =>
      processMarkdownForDisplay(markdown, {
        revert: false,
        withTwitterPreview: mode === "read" && withTwitterPreview,
      }),
    [markdown, mode, withTwitterPreview]
  );

  const handleEditorChange = useCallback(
    (value: string) => {
      // Read mode holds display-only decoded code text, so it must never be saved
      if (mode === "read") return;
      // Revert the MathJax transformation before passing the markdown to the parent component
      onChange?.(
        processMarkdown(value, { revert: true, withTwitterPreview: false })
      );
    },
    [mode, onChange]
  );
  const debouncedHandleEditorChange = useDebouncedCallback(
    handleEditorChange,
    500,
    { leading: true }
  );

  useEffect(() => {
    if (mode == "read") {
      editorRef.current?.setMarkdown(formattedMarkdown);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formattedMarkdown]);

  const jsxDescriptors: JsxComponentDescriptor[] = useMemo(
    () => [embeddedQuestionDescriptor, tweetDescriptor],
    []
  );

  const imageUploadHandler = useCallback(
    async (image: File) => {
      const MAX_FILE_SIZE_MB = 3;
      const maxFileSizeBytes = MAX_FILE_SIZE_MB * 1024 * 1024;
      if (image.size > maxFileSizeBytes) {
        const msg = t("fileSizeExceedsLimit", { value: MAX_FILE_SIZE_MB });
        toast(msg);
        return Promise.reject(new Error(msg));
      }

      const formData = new FormData();
      formData.append("image", image);
      const response = await uploadImage(formData);
      if (!!response && "errors" in response) {
        console.error(response.errors);
        const msg = t("errorUploadingImage");
        toast(msg);
        return Promise.reject(
          new Error(response.errors?.message ?? "Error uploading image")
        );
      } else {
        return response.url;
      }
    },
    [t]
  );

  const baseFormattingPlugins = useMemo(() => {
    const common = [
      safeHtmlPlugin(),
      headingsPlugin(),
      listsPlugin(),
      linkPlugin({
        withUgcLinks,
        linkParenthesizedUrls: mode === "read",
      }),
      ...(withUserMentions
        ? [
            mentionsPlugin({
              initialMention,
              userPermission,
            }),
          ]
        : []),
      quotePlugin(),
      markdownShortcutPlugin(),
      thematicBreakPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      imagePlugin({
        disableImageSettingsButton: true,
        imageUploadHandler,
      }),
      equationPlugin(),
    ];

    // Always register codeBlockPlugin so pre-existing ``` fences in the source
    // markdown parse — otherwise MDXEditor throws on unknown "code" nodes.
    // `withCodeBlocks` only gates the insert-code-block toolbar affordance and
    // the rich CodeMirror editing experience.
    if (!withCodeBlocks || mode === "read") {
      return [
        ...common,
        codeBlockPlugin({
          codeBlockEditorDescriptors: [PrismCodeBlockDescriptor],
        }),
      ];
    }
    return [
      ...common,
      codeBlockPlugin({ defaultCodeBlockLanguage: "text" }),
      codeMirrorPlugin({
        codeBlockLanguages: CANONICAL_TO_LABEL,
      }),
      codeFenceShortcutPlugin(),
    ];
  }, [
    withUgcLinks,
    withUserMentions,
    initialMention,
    userPermission,
    imageUploadHandler,
    mode,
    withCodeBlocks,
  ]);

  const editorToolbarPlugin = useMemo(() => {
    if (mode === "read") return null;

    return toolbarPlugin({
      toolbarContents: () => <EditorToolbar withCodeBlocks={withCodeBlocks} />,
    });
  }, [mode, withCodeBlocks]);

  const editorDiffSourcePlugin = useMemo(() => {
    if (mode === "read") return null;
    return diffSourcePlugin({ viewMode: "rich-text" });
  }, [mode]);

  const plugins = useMemo(() => {
    const list = [
      ...baseFormattingPlugins,
      jsxPlugin({ jsxComponentDescriptors: jsxDescriptors }),
      literalEntitiesPlugin({
        decoding: mode === "read" ? legacyEntityDecoding : null,
      }),
    ];
    if (editorToolbarPlugin) list.push(editorToolbarPlugin);
    if (mode === "read") list.push(trimTrailingParagraphPlugin());
    else list.push(errorRecoveryPlugin());
    if (editorDiffSourcePlugin) list.push(editorDiffSourcePlugin);
    return list;
  }, [
    baseFormattingPlugins,
    jsxDescriptors,
    editorToolbarPlugin,
    editorDiffSourcePlugin,
    mode,
    legacyEntityDecoding,
  ]);

  const lexicalTheme = useMemo(
    () => ({
      beautifulMentions: beautifulMentionsTheme,
      text: { underline: "underline" },
    }),
    []
  );

  if (errorMarkdown) {
    return <div className="whitespace-pre-line">{errorMarkdown}</div>;
  }

  return (
    <MDXEditor
      // Inline code is decoded at import, and setMarkdown ignores an unchanged
      // string, so a decoding flip needs a fresh read-only editor
      key={mode === "read" ? legacyEntityDecoding : undefined}
      ref={mergeRefs([editorRef, forwardedRef])}
      className={cn(
        "content markdown-editor",
        {
          "dark-theme": theme === "dark",
          "markdown-editor-read": mode === "read",
        },
        className
      )}
      contentEditableClassName={cn(
        { "!p-0": mode === "read" },
        "mdx-content-editable",
        contentEditableClassName
      )}
      markdown={formattedMarkdown}
      onChange={debouncedHandleEditorChange}
      onBlur={onBlur}
      onError={(err) => {
        console.warn(err);
        if (mode === "read") {
          requestAnimationFrame(() => {
            setErrorMarkdown(markdown);
          });
        }
      }}
      readOnly={mode === "read"}
      plugins={plugins}
      lexicalTheme={lexicalTheme}
    />
  );
};

export default InitializedMarkdownEditor;
