This is a [Next.js](https://nextjs.org/) project bootstrapped with [
`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

Install packages:

Ensure to add environment variables in `.env` file according to `.env.example`.

```bash
bun install
```

Run the development server:

```bash
bun run dev
```

### Linting and formatting

[Oxlint](https://oxc.rs/docs/guide/usage/linter) and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) lint and format the frontend. Their config lives in `.oxlintrc.json` and `.oxfmtrc.json`, and CI checks both.

```bash
bun run lint
bun run format
```

Type checking uses TypeScript 7. Editors need its new language server to report the same errors as CI.

To set up linting, format on save and type checking in your editor, run `bun install`, then follow the steps below. Editor settings are not committed, so add them to your own.

**VS Code and Cursor:** install [Oxc](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode) and [TypeScript 7](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview), then add this to `.vscode/settings.json` in the repo root:

```json
{
  "js/ts.experimental.useTsgo": true,
  "js/ts.tsdk.path": "./front_end/node_modules/typescript",
  "[javascript][javascriptreact][typescript][typescriptreact][css][scss]": {
    "editor.defaultFormatter": "oxc.oxc-vscode",
    "editor.formatOnSave": true
  }
}
```

**Zed:** install [Oxc](https://zed.dev/extensions/oxc) and [TypeScript Language Server](https://zed.dev/extensions/tsgo), then add this to `.zed/settings.json` in the repo root. The `binary` paths make Zed use the Oxc versions installed in `front_end`. The TypeScript extension uses the latest release unless you [pin a version](https://github.com/zed-extensions/tsgo#specifying-a-package-version).

```json
{
  "lsp": {
    "oxlint": {
      "binary": {
        "path": "node",
        "arguments": ["front_end/node_modules/oxlint/bin/oxlint", "--lsp"]
      }
    },
    "oxfmt": {
      "binary": {
        "path": "node",
        "arguments": ["front_end/node_modules/oxfmt/bin/oxfmt", "--lsp"]
      }
    }
  },
  "languages": {
    "JavaScript": {
      "language_servers": [
        "typescript-ls",
        "!vtsls",
        "!typescript-language-server",
        "..."
      ],
      "format_on_save": "on",
      "formatter": { "language_server": { "name": "oxfmt" } }
    },
    "TypeScript": {
      "language_servers": [
        "typescript-ls",
        "!vtsls",
        "!typescript-language-server",
        "..."
      ],
      "format_on_save": "on",
      "formatter": { "language_server": { "name": "oxfmt" } }
    },
    "TSX": {
      "language_servers": [
        "typescript-ls",
        "!vtsls",
        "!typescript-language-server",
        "..."
      ],
      "format_on_save": "on",
      "formatter": { "language_server": { "name": "oxfmt" } }
    }
  }
}
```

**JetBrains:** install [Oxc](https://plugins.jetbrains.com/plugin/27061-oxc), then turn on Oxfmt under Settings > Tools > Actions on Save. Versions 2026.2 and later use the project's TypeScript 7 by default.

### Automatically generate missing translation messages

1. Add `OPENAI_API_KEY` to `front_end/.env` folder

```bash
bun run translations:generate
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
