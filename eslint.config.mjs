import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // A sleep makes a test slow and flaky: wait for the condition instead.
    files: ["tests/e2e/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='waitForTimeout']",
          message:
            "Wait for a condition (expect, expect.poll, waitFor*), not a fixed time.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Installed by the code factory and its UI kit; they keep their upstream code.
    ".claude/**",
    ".agents/**",
    ".cursor/**",
    "scripts/**",
    "tests/ui/**",
    "playwright.ui.config.ts",
  ]),
]);

export default eslintConfig;
