import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const BROWSER_GLOBALS = [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "Notification",
  "fetch",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/domain/**/*.ts"],
    ignores: ["src/domain/**/*.test.ts"],
    rules: {
      "no-restricted-globals": ["error", ...BROWSER_GLOBALS],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-*",
                "next",
                "next/*",
                "@/application",
                "@/application/*",
                "@/infrastructure",
                "@/infrastructure/*",
                "@/composition",
                "@/composition/*",
                "@/presentation",
                "@/presentation/*",
                "@/app",
                "@/app/*",
              ],
              message:
                "Domain modules must remain pure and cannot depend on React, Next.js, application, infrastructure, presentation, or composition roots.",
            },
            {
              regex: "^\\.\\./(?!shared/date$).*",
              message:
                "Domain modules cannot escape src/domain via relative imports or re-exports (only ../shared/date is allowed).",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date']",
          message:
            "Do not call new Date() inside domain logic. Pass LocalDate or Date parameters instead.",
        },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message:
            "Do not call Date.now() inside domain logic. Pass LocalDate or Date parameters instead.",
        },
      ],
    },
  },
  {
    files: ["src/application/**/*.ts"],
    ignores: ["src/application/**/*.test.ts"],
    rules: {
      "no-restricted-globals": ["error", ...BROWSER_GLOBALS],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-*",
                "next",
                "next/*",
                "@/infrastructure",
                "@/infrastructure/*",
                "@/composition",
                "@/composition/*",
                "@/presentation",
                "@/presentation/*",
                "@/app",
                "@/app/*",
              ],
              message:
                "Application modules cannot depend on React, Next.js, concrete adapters, presentation modules, or composition roots.",
            },
            {
              regex:
                "^(?:\\.\\./)+(?:infrastructure|composition|presentation|app)(?:/.*)?$",
              message:
                "Application modules cannot import or re-export concrete adapters, composition roots, or presentation layers via relative paths.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/presentation/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}"],
    ignores: ["src/presentation/**/*.test.{ts,tsx}", "src/app/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/composition/public-garden",
              importNames: ["getBackendApiBaseUrl", "publicGardenSchema"],
              message:
                "UI modules must not import re-exported infrastructure adapter symbols from @/composition/public-garden.",
            },
          ],
          patterns: [
            {
              group: ["@/infrastructure", "@/infrastructure/*"],
              message:
                "UI components, features, and routes must depend on application contracts or composition facades rather than concrete infrastructure adapters.",
            },
            {
              regex: "^(?:\\.\\./)+infrastructure(?:/.*)?$",
              message:
                "UI components, features, and routes cannot import concrete infrastructure adapters via relative paths.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/shared/**/*.ts"],
    ignores: ["src/shared/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-*",
                "next",
                "next/*",
                "@/domain",
                "@/domain/*",
                "@/application",
                "@/application/*",
                "@/infrastructure",
                "@/infrastructure/*",
                "@/composition",
                "@/composition/*",
                "@/presentation",
                "@/presentation/*",
                "@/app",
                "@/app/*",
              ],
              message:
                "Shared utilities must remain neutral and cannot depend on application layers or frameworks.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/presentation/features/share/ShareGardenSection.tsx"],
    rules: {
      "no-restricted-globals": ["error", "fetch"],
    },
  },
  {
    files: [
      "src/presentation/features/reminders/ReminderSettingsSection.tsx",
      "src/presentation/features/reminders/ReminderWatcher.tsx",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        "localStorage",
        "sessionStorage",
        "Notification",
      ],
    },
  },
  {
    files: ["src/infrastructure/storage/local-repository.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/domain/habits",
                "@/domain/schedule",
                "@/domain/unlocks",
                "../../domain/habits",
                "../../domain/schedule",
                "../../domain/unlocks",
              ],
              message:
                "Local storage persistence must not orchestrate habit, schedule, or unlock business rules directly.",
            },
          ],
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
