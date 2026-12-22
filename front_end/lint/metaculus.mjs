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

export default {
  meta: { name: "metaculus" },
  rules: { "no-inline-server-directive": noInlineServerDirective },
};
