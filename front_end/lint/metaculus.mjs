const DIRECTIVES = new Set(["use server", "use cache"]);

// Next.js encrypts the variables that inline server actions capture. We build and
// run with different encryption keys (see the Dockerfile), so an inline action on
// a prerendered page can't be decrypted and always fails.
const noInlineServerDirective = {
  create(context) {
    const check = (node) => {
      if (node.body?.type !== "BlockStatement") return;

      for (const statement of node.body.body) {
        if (!DIRECTIVES.has(statement.directive)) continue;

        context.report({
          node: statement,
          message: `Move this function to a file that starts with "${statement.directive}". Inline ones encrypt captured variables, which breaks on prerendered pages because our build and runtime keys differ (see Dockerfile).`,
        });
      }
    };

    return {
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check,
    };
  },
};

// A tab opened before a deploy can request a chunk that no longer exists. Unless
// the import handles that, React replaces the whole page with the error page.
const requireMissingChunkHandler = {
  create(context) {
    let isClientFile = false;
    let dynamicName;

    return {
      Program(node) {
        for (const statement of node.body) {
          if (statement.directive === "use client") isClientFile = true;
          if (
            statement.type === "ImportDeclaration" &&
            statement.source.value === "next/dynamic"
          ) {
            dynamicName = statement.specifiers.find(
              ({ type }) => type === "ImportDefaultSpecifier"
            )?.local.name;
          }
        }
      },
      ImportExpression(node) {
        if (!isClientFile || !dynamicName) return;

        // Follow the chain: import().then().catch()
        let last = node;
        while (
          last.parent.type === "MemberExpression" &&
          last.parent.parent.type === "CallExpression"
        ) {
          last = last.parent.parent;
        }
        // It has to come last: a .then() after it would look for its named export
        // on the fallback
        if (
          last.callee?.property?.name === "catch" &&
          last.arguments[0]?.name === "keepPageOnMissingChunk"
        ) {
          return;
        }

        let parent = last.parent;
        while (parent && parent.callee?.name !== dynamicName) {
          parent = parent.parent;
        }
        if (!parent) return;

        context.report({
          node,
          message:
            "End this import with .catch(keepPageOnMissingChunk) from @/components/outdated_page_notice. Without it, a tab opened before a deploy can lose the whole page when this chunk is gone.",
        });
      },
    };
  },
};

export default {
  meta: { name: "metaculus" },
  rules: {
    "no-inline-server-directive": noInlineServerDirective,
    "require-missing-chunk-handler": requireMissingChunkHandler,
  },
};
