import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Files that still use `any` types and manual memoization.
// They are rewritten in Phase 0 sessions 3-5, so their lint errors are
// downgraded to warnings until then. Remove entries as files are ported.
const legacyFiles = [
  "src/app/dashboard/page.tsx",
  "src/app/report/**/page.tsx",
  "src/app/api/generate-questions/route.ts",
  "src/app/api/interview/report/route.ts",
  "src/app/api/process-resume/route.ts",
  "src/components/AnalyticsGrid.tsx",
  "src/components/NavLinks.tsx",
  "src/components/OnboardingForm.tsx",
  "src/components/ProfileForm.tsx",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: legacyFiles,
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  // All configuration goes through the validated env (src/lib/env.ts).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/env.ts", "src/**/*.test.{ts,tsx}", "src/test/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: "Read configuration with getEnv() from @/lib/env instead of process.env.",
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
    // Separate CDK app with its own toolchain.
    "infra/**",
  ]),
]);

export default eslintConfig;
