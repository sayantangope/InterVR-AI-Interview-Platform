import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

// Files that still use `any` types and manual memoization.
// They are rewritten in Phase 0 sessions 3-5, so their lint errors are
// downgraded to warnings until then. Remove entries as files are ported.
const legacyFiles = [
  "src/app/dashboard/page.tsx",
  "src/app/report/**/page.tsx",
  "src/components/AnalyticsGrid.tsx",
  "src/components/NavLinks.tsx",
  "src/components/OnboardingForm.tsx",
  "src/components/ProfileForm.tsx",
];

// ── Module boundaries (PRD 3.1) ──────────────────────────────────────────────
// Modules talk to each other only through service.ts; server pages and routes
// use a module's service.ts and schemas.ts; client code never imports modules;
// only a module's repo.ts (and the auth guard) touches the Mongoose models.
const MODULE_ELEMENTS = [
  { type: "module", pattern: "src/modules/*", capture: ["name"], partialMatch: false },
  { type: "app", pattern: "src/app", partialMatch: false },
  { type: "components", pattern: "src/components", partialMatch: false },
  { type: "hooks", pattern: "src/hooks", partialMatch: false },
  { type: "lib", pattern: "src/lib", partialMatch: false },
  { type: "jobs", pattern: "src/jobs", partialMatch: false },
  { type: "models", pattern: "src/models", partialMatch: false },
];
const MODULE_FILES = [
  { pattern: "src/modules/*/service.ts", category: "service" },
  { pattern: "src/modules/*/schemas.ts", category: "schemas" },
  { pattern: "src/models/session-status.ts", category: "constants" },
];
const TEST_FILES = ["**/*.test.{ts,tsx}", "src/test/**"];

/** `libMayUseServices`: page-guards.ts runs on the server and calls a service. `mayUseModels`: repo.ts files and the auth guard. */
function boundaryPolicies({ libMayUseServices = false, mayUseModels = false } = {}) {
  const otherModule = { type: "module", captured: { name: "!{{ from.element.captured.name }}" } };
  const policies = [
    {
      from: { element: { type: "module" } },
      disallow: { to: { element: otherModule } },
      message: "A module may only import another module's service.ts (not its repo, schemas or helpers).",
    },
    {
      from: { element: { type: "module" } },
      allow: { to: { element: otherModule, file: { categories: "service" } } },
    },
    {
      from: { element: { type: "app" } },
      disallow: { to: { element: { type: "module" } } },
      message: "Routes and pages may only import a module's service.ts or schemas.ts.",
    },
    {
      from: { element: { type: "app" } },
      allow: { to: { element: { type: "module" }, file: { categories: ["service", "schemas"] } } },
    },
    {
      from: { element: { type: "jobs" } },
      disallow: { to: { element: { type: "module" } } },
      message: "Jobs may only import a module's service.ts.",
    },
    {
      from: { element: { type: "jobs" } },
      allow: { to: { element: { type: "module" }, file: { categories: "service" } } },
    },
    {
      from: { element: { types: ["lib", "components", "hooks", "module"] } },
      disallow: { to: { element: { type: "jobs" } } },
      message: "Only routes and pages (src/app) may enqueue jobs.",
    },
    {
      from: { element: { types: ["components", "hooks"] } },
      disallow: { to: { element: { type: "module" } } },
      message: "Modules are server-only: client code must call the /api/v1 API instead.",
    },
    {
      from: { element: { type: "lib" } },
      disallow: { to: { element: { type: "module" } } },
      message: "Shared lib code must not depend on modules.",
    },
    ...(libMayUseServices
      ? [{ from: { element: { type: "lib" } }, allow: { to: { element: { type: "module" }, file: { categories: "service" } } } }]
      : []),
    ...(mayUseModels
      ? []
      : [
          {
            // Types are fine anywhere; only runtime use of a model (querying a collection) is restricted.
            dependency: { kind: "value" },
            disallow: { to: { element: { type: "models" } } },
            message: "Only a module's repo.ts may use the Mongoose models.",
          },
          // Plain constants that live next to the models (no database access).
          { allow: { to: { file: { categories: "constants" } } } },
        ]),
  ];
  return ["error", { default: "allow", policies }];
}

const boundariesSettings = {
  "boundaries/elements": MODULE_ELEMENTS,
  "boundaries/files": MODULE_FILES,
};
const SOURCE = "src/**/*.{ts,tsx}";
const REPO_FILES = ["src/modules/*/repo.ts", "src/lib/auth/guards.ts"];
const PAGE_GUARDS = ["src/lib/auth/page-guards.ts"];

const boundaryConfigs = [
  {
    files: [SOURCE],
    ignores: [...TEST_FILES, ...REPO_FILES, ...PAGE_GUARDS],
    plugins: { boundaries },
    settings: boundariesSettings,
    rules: { "boundaries/dependencies": boundaryPolicies() },
  },
  {
    files: REPO_FILES,
    plugins: { boundaries },
    settings: boundariesSettings,
    rules: { "boundaries/dependencies": boundaryPolicies({ mayUseModels: true }) },
  },
  {
    files: PAGE_GUARDS,
    plugins: { boundaries },
    settings: boundariesSettings,
    rules: { "boundaries/dependencies": boundaryPolicies({ libMayUseServices: true }) },
  },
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
    // public-env.ts and the two instrumentation files read build-time variables Next.js has to see literally.
    ignores: [
      "src/lib/env.ts",
      "src/lib/public-env.ts",
      "src/instrumentation.ts",
      "src/proxy.ts",
      "src/instrumentation-client.ts",
      "src/**/*.test.{ts,tsx}",
      "src/test/**",
    ],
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
  ...boundaryConfigs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    "playwright-report/**",
    "test-results/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Separate CDK app with its own toolchain.
    "infra/**",
  ]),
]);

export default eslintConfig;
