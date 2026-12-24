const getTargetFile = (directive) => {
  if (directive === "use server") return "an actions.ts(x) file";
  // Includes variants such as "use cache: remote"
  if (directive?.startsWith("use cache")) return "a file";
};

// Next.js encrypts the variables that inline server actions capture. We build and
// run with different encryption keys (see the Dockerfile), so an inline action on
// a prerendered page can't be decrypted and always fails.
const noInlineServerDirective = {
  create(context) {
    const check = (node) => {
      if (node.body?.type !== "BlockStatement") return;

      for (const statement of node.body.body) {
        const file = getTargetFile(statement.directive);
        if (!file) continue;

        context.report({
          node: statement,
          message: `Move this function to ${file} that starts with "${statement.directive}". Inline ones encrypt captured variables, which breaks on prerendered pages because our build and runtime keys differ (see Dockerfile).`,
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

// Every export of a file that starts with "use server" can be called from the
// browser.
const serverDirectiveOnlyInActions = {
  create(context) {
    return {
      Program(node) {
        if (/[\\/]actions\.tsx?$/.test(context.filename)) return;

        const directive = node.body.find(
          (statement) => statement.directive === "use server"
        );
        if (!directive) return;

        context.report({
          node: directive,
          message:
            'Only actions.ts(x) files can start with "use server". Move the actions there and keep the rest as plain server code.',
        });
      },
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
    "server-directive-only-in-actions": serverDirectiveOnlyInActions,
    "require-missing-chunk-handler": requireMissingChunkHandler,
  },
};
