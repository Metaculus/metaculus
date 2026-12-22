import { Config } from "tailwindcss";

import originalConfig from "./tailwind.config";

/*
  Only used by Oxfmt to sort Tailwind classes (see .oxfmtrc.json).

  Our custom dark mode variant makes Tailwind sort `dark:` classes last, after
  `sm:`, `md:` and so on. The built-in "class" mode sorts them before the
  breakpoints, which is the order used across the codebase.
*/

const config: Config = {
  ...originalConfig,
  darkMode: ["class"],
};

export default config;
