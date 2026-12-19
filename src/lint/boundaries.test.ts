import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";

// Proves the import-boundary rules actually fire (and let the allowed imports through).
// Virtual files are linted with the project's real eslint.config.mjs.
const eslint = new ESLint({ cwd: process.cwd() });

async function boundaryErrors(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "boundaries/dependencies" && m.severity === 2).map((m) => m.message);
}

const bad = async (filePath: string, code: string) => {
  const errors = await boundaryErrors(filePath, code);
  assert.ok(errors.length > 0, `expected a boundary error in ${filePath}: ${code}`);
};
const good = async (filePath: string, code: string) => {
  assert.deepEqual(await boundaryErrors(filePath, code), [], `unexpected boundary error in ${filePath}: ${code}`);
};

test("a module may import another module's service.ts only", async () => {
  const file = "src/modules/reporting/zz-sample.ts";
  await good(file, 'import { findSession } from "../interview-session/service";\nvoid findSession;');
  await good(file, 'import { findSession } from "@/modules/interview-session/service";\nvoid findSession;');
  await bad(file, 'import { getSession } from "../interview-session/repo";\nvoid getSession;');
  await bad(file, 'import { getSession } from "@/modules/interview-session/repo";\nvoid getSession;');
  await bad(file, 'import { createSessionSchema } from "../interview-session/schemas";\nvoid createSessionSchema;');
  await bad(file, 'import { toClientSession } from "../interview-session/serializers";\nvoid toClientSession;');
});

test("a module's own files can import each other freely", async () => {
  await good("src/modules/reporting/zz-sample.ts", 'import { getReport } from "./repo";\nimport { buildBreakdown } from "./breakdown";\nvoid getReport; void buildBreakdown;');
});

test("routes and pages may use a module's service.ts and schemas.ts, not its repo", async () => {
  const file = "src/app/api/v1/zz/route.ts";
  await good(file, 'import { createSession } from "@/modules/interview-session/service";\nvoid createSession;');
  await good(file, 'import { createSessionSchema } from "@/modules/interview-session/schemas";\nvoid createSessionSchema;');
  await bad(file, 'import { getSession } from "@/modules/interview-session/repo";\nvoid getSession;');
  await bad(file, 'import { toClientSession } from "@/modules/interview-session/serializers";\nvoid toClientSession;');
});

test("client code (components, hooks) never imports modules", async () => {
  await bad("src/components/ZzSample.tsx", 'import { createSession } from "@/modules/interview-session/service";\nvoid createSession;');
  await bad("src/hooks/zzSample.ts", 'import { createSessionSchema } from "@/modules/interview-session/schemas";\nvoid createSessionSchema;');
});

test("shared lib code does not depend on modules, except the server page guards", async () => {
  await bad("src/lib/zz-sample.ts", 'import { getOrCreateProfile } from "@/modules/profile-resume/service";\nvoid getOrCreateProfile;');
  await good("src/lib/auth/page-guards.ts", 'import { getOrCreateProfile } from "@/modules/profile-resume/service";\nvoid getOrCreateProfile;');
  await bad("src/lib/auth/page-guards.ts", 'import { getSession } from "@/modules/interview-session/repo";\nvoid getSession;');
});

test("only repo.ts (and the auth guard) use the Mongoose models at runtime; types are fine", async () => {
  await good("src/modules/reporting/repo.ts", 'import { Report } from "@/models";\nvoid Report;');
  await good("src/lib/auth/guards.ts", 'import { InterviewSession } from "@/models";\nvoid InterviewSession;');
  await bad("src/modules/reporting/service.ts", 'import { Report } from "@/models";\nvoid Report;');
  await bad("src/app/api/v1/zz/route.ts", 'import { Report } from "@/models";\nvoid Report;');
  await bad("src/lib/zz-sample.ts", 'import { Report } from "@/models";\nvoid Report;');
  await good("src/modules/reporting/service.ts", 'import type { ReportDoc } from "@/models";\nexport type X = ReportDoc;');
  await good("src/lib/interview/status.ts", 'import { SESSION_STATUSES } from "@/models/session-status";\nvoid SESSION_STATUSES;');
});

test("tests are exempt", async () => {
  await good("src/modules/reporting/zz-sample.test.ts", 'import { getSession } from "../interview-session/repo";\nimport { Report } from "@/models";\nvoid getSession; void Report;');
});

test("jobs use a module's service.ts only; only routes and pages enqueue jobs", async () => {
  const file = "src/jobs/zz-sample.ts";
  await good(file, 'import { aggregateForReport } from "@/modules/reporting/service";\nvoid aggregateForReport;');
  await bad(file, 'import { getReport } from "@/modules/reporting/repo";\nvoid getReport;');
  await good("src/app/api/v1/zz/route.ts", 'import { enqueueJob } from "@/jobs";\nvoid enqueueJob;');
  await bad("src/lib/zz-sample.ts", 'import { enqueueJob } from "@/jobs";\nvoid enqueueJob;');
  await bad("src/modules/reporting/zz-sample.ts", 'import { enqueueJob } from "@/jobs";\nvoid enqueueJob;');
  await bad("src/hooks/zzSample.ts", 'import { enqueueJob } from "@/jobs";\nvoid enqueueJob;');
});
