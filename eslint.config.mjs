import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/lib/domain/**/*.ts"],
    ignores: ["src/lib/domain/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react-*",
                "next",
                "next/*",
                "@/lib/storage",
                "@/lib/storage/*",
              ],
              message:
                "Domain modules must remain pure and cannot import React, Next.js, or storage.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date']",
          message:
            "Do not call new Date() inside domain logic. Pass LocalDate parameters instead.",
        },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message:
            "Do not call Date.now() inside domain logic. Pass LocalDate parameters instead.",
        },
      ],
    },
  },
  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
