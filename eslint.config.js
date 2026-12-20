import js from "@eslint/js";
import prettier from "eslint-plugin-prettier/recommended";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "home/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
  {
    // PascalCase file names, except files whose names are fixed by tooling.
    files: ["**/*.{js,ts}"],
    ignores: ["**/eslint.config.js"],
    plugins: { unicorn },
    rules: {
      "unicorn/filename-case": [
        "error",
        { case: "pascalCase", checkDirectories: false },
      ],
    },
  },
  // Must be last: runs Prettier as a lint rule and disables conflicting style rules.
  prettier,
);
