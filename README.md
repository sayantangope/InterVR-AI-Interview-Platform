# InterVR - AI Interview Platform

AI mock-interview platform. A 3D avatar interviewer asks questions tailored to your resume, target role or a job description. You answer by voice or in a code editor, AI grades every answer, and a final report gives strengths, gaps, a hire recommendation and a trust score from proctoring signals.

## Features

- Resume upload and AI parsing into skills, experience and projects
- Interview setup: topic, difficulty, duration, tone and interviewer (Michael or Bella), plus an optional pasted job description that shapes the questions together with your resume
- Live interview with a lip-synced 3D avatar, voice answers (speech-to-text), text fallback and a Monaco code editor
- Per-answer grading, code analysis and a final report
- Progress page (`/progress`): score trend per topic, weak areas (lowest-scoring topic and question type over your last 5 interviews) with a "Practise this next" button that pre-fills a new interview, and your history
- Integrity monitoring: tab switches, window blur, paste events, gaze and head pose, shown as indicators and never an automatic fail

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 + shadcn/ui, Vercel AI SDK with Gemini, AssemblyAI (STT), Unreal Speech (TTS), three.js / react-three-fiber (avatar), MediaPipe, Monaco.

**Target stack (migration in progress, see [docs/PRD.md](docs/PRD.md) sections 3-4):** MongoDB Atlas + Mongoose, Clerk (email and password sign-in), and AWS for the rest (S3, CloudFront, SES, SQS + Step Functions + Lambda, Amplify Hosting, CloudWatch, CDK), region `ap-south-1`. Supabase has been removed: auth is Clerk and data is MongoDB. File storage is a local-disk driver (`STORAGE_DRIVER=local`, the default) or a private Amazon S3 bucket (`STORAGE_DRIVER=s3`).

## Architecture

A modular monolith (Next.js) with server-only data access: the browser never talks to the database or storage directly. Background jobs run inline locally and on SQS + Lambda in AWS. Full details are in [docs/PRD.md](docs/PRD.md).

## Setup

Requires Node 20+ and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev                     # http://localhost:3000
```

Two ready-made modes pick their settings from one env file each (values from that file win over the other file and over your shell):

| Command | Env file | File storage |
| --- | --- | --- |
| `pnpm dev:aws` | `.env` | Amazon S3 (`STORAGE_DRIVER=s3`, needs `S3_BUCKET`, `AWS_REGION`, ideally `AWS_PROFILE`) |
| `pnpm dev:local` | `.env.local` | Files in `LOCAL_UPLOAD_DIR` (`STORAGE_DRIVER=local`), no AWS needed |

Next.js allows one dev server per project folder, so stop one before starting the other. Both use port 3000 (set `PORT` to change it; the bucket's CORS only allows `http://localhost:3000`).

## API and code layout

All endpoints live under `/api/v1` (plus the public `GET /api/health` and the signed `POST /api/webhooks/clerk`). Every handler does guard -> Zod validation -> module service, and answers `{ "data": ... }` or `{ "error": { "code", "message", "retryable" } }`. Raw database and provider errors are never returned. Each response carries an `x-request-id` header, and the same id (plus `sessionId` where there is one) is on every server log line. Logs are JSON (pino) and never contain transcripts, answers, code, resumes or other personal data. Set `LOG_LEVEL` to change verbosity.

| Method and path | Purpose |
| --- | --- |
| `GET/PATCH /me/profile`, `PATCH /me/account` | Profile and account |
| `GET /me/usage` | This month's interview quota (shown on the dashboard) |
| `GET/POST /me/consents` | Where the caller stands on the camera/microphone and terms consents; record one (the server picks the version) |
| `GET /me/export` | Download all of the caller's data as one JSON file |
| `DELETE /me` | Delete the account: documents, files, then the Clerk user. Body `{ "confirm": "DELETE" }` |
| `GET /me/progress` | Score trend per topic, weak areas with a ready-made practice setup, and history (50 sessions) |
| `POST /resumes/upload-url`, `PUT /resumes/{id}/file` (local driver only), `POST /resumes/{id}/parse` | Resume upload and parsing |
| `GET/POST /sessions`, `GET /sessions/{id}` | Create and read sessions; `POST` takes an optional `jdText` (job description, up to 10,000 characters) |
| `POST /sessions/{id}/questions` | Generate questions (only while `pending` or `failed`) |
| `POST /sessions/{id}/turns` | Submit an answer; send an `Idempotency-Key` header |
| `POST /sessions/{id}/stt`, `/tts`, `/code-analysis`, `/integrity-events` | Interview helpers |
| `POST /sessions/{id}/complete` | End the interview and queue the report: 202 while it generates, 200 if it already exists |
| `GET /sessions/{id}/status` | Session status and report id; the interview page polls it every 3 s |
| `GET /reports/{id}` | Report and breakdown |
| `GET/POST /speech/tts` | Voice check and session-less speech (interviewer preview) |

Server logic is split into modules in `src/modules/<module>/`: `service.ts` (the only file other code imports), `repo.ts` (database access, private to the module) and `schemas.ts` (Zod request schemas). `eslint-plugin-boundaries` enforces this in `pnpm lint`: modules import each other only through `service.ts`, routes and pages use `service.ts` and `schemas.ts`, client code never imports modules, and only `repo.ts` uses the Mongoose models. Configuration is read only through `getEnv()` in `src/lib/env.ts`, which validates the environment with Zod (`process.env` is banned elsewhere in `src/`, except `src/lib/public-env.ts` and the two `instrumentation` files, which read the build-time variables Next.js has to see literally).

## Background jobs

Reports are generated by a job, not inside the request. `POST /sessions/{id}/complete` answers 202 and publishes `interview.completed` (ids only: `{ type, userId, sessionId }`). The job is a pipeline of steps in `src/jobs/steps.ts`: `aggregateScores`, `computeTrustScore` (0-100 from the stored integrity events), `generateReport` (the LLM's report is parked on the session as `reportDraft`, so a retry never calls the model twice), `saveReport` (one report per session) and `sendReportEmail` (a failing email never fails the report). Each step is safe to run twice, and records `reportStep`, which `GET /sessions/{id}/status` returns so the interview page can show progress while it polls every 3 s. If a step keeps failing the session becomes `report_failed` and the page offers a retry.

- `JOBS_MODE=inline` (default): the pipeline runs in the server process right after the 202 (`src/jobs/pipeline.ts`, 3 retries with 2 s, 4 s, 8 s waits). No AWS account is needed.
- `JOBS_MODE=sqs`: the message goes to the queue in `JOBS_QUEUE_URL`. A starter Lambda starts one Step Functions execution per message, and each step runs as its own Lambda (`lambdas/`, bundled from `src/jobs`).
- `EMAIL_DRIVER=console` (default) prints the "report ready" email to the terminal with the address masked; `EMAIL_DRIVER=ses` sends it through Amazon SES from `SES_FROM_EMAIL`.

### Background jobs on AWS (`infra/lib/jobs-stack.ts`, stack `IntervrJobs`)

SQS queue + dead-letter queue (`maxReceiveCount` 3) -> starter Lambda -> Step Functions state machine (each step retries 3 times with exponential backoff; any step that still fails runs `markReportFailed`) -> Lambdas (Node 22, arm64, X-Ray on, one least-privilege role each). Secrets live in Secrets Manager (`intervr/app`). CloudWatch alarms (DLQ not empty, failed executions, errors per Lambda) notify an SNS topic.

```bash
cd infra
npm install
npx cdk diff IntervrJobs -c alarmEmail=you@example.com -c sesFromEmail=you@example.com -c appUrl=https://app.example.com
npx cdk deploy IntervrJobs ...same -c flags...      # only after reviewing the diff

# After the first deploy, put the real values into the secret (never in code):
aws secretsmanager put-secret-value --region ap-south-1 --secret-id intervr/app \
  --secret-string '{"MONGODB_URI":"...","MONGODB_DB":"...","GOOGLE_GEMINI_API_KEY":"..."}'
```

Then set `JOBS_MODE=sqs` and `JOBS_QUEUE_URL` (the `JobsQueueUrl` output) for the web app; its role needs `sqs:SendMessage` on `JobsQueueArn` (the local dev user gets it from the stack). Atlas must accept connections from the Lambdas: they run outside a VPC and have no fixed IP.

**SES.** Verify the sender: deploy with `-c sesFromEmail=you@example.com`, then open the verification email AWS sends. New accounts are in the SES *sandbox*: mail can only go to verified addresses (`aws sesv2 create-email-identity --email-identity tester@example.com --region ap-south-1`). To email any candidate, request production access (SES console -> Account dashboard -> Request production access, or `aws sesv2 put-account-details --production-access-enabled --mail-type TRANSACTIONAL --website-url <url> --use-case-description "<text>" --region ap-south-1`) and describe how you handle bounces and complaints. When you own a domain, create a domain identity instead: add the three DKIM CNAME records (plus SPF and DMARC) and change the sender.

## Progress and job descriptions

- **Progress.** `src/modules/analytics` runs two MongoDB aggregation pipelines, both starting with a match on the signed-in user's id. Trends use the report score of your last 50 completed interviews, grouped by topic (an interview with several topics counts for each). Weak areas use the grading of your last 5 completed interviews: each question counts once with its latest graded attempt, answers are grouped by topic and question category, and a group needs at least 2 answers. "Practise this next" links to `/dashboard?topics=...&difficulty=...`; the difficulty is the interview's own level, or one level easier when the average is under 5/10.
- **Job description.** Stored as `jdText` on the session and used only when questions are generated, wrapped in `<job_description>` and treated as untrusted data like the resume (prompt `questions-v2`). The text is never sent back to the browser or logged. Topics are still required.

After pulling this change run `pnpm db:indexes` once to create the `userId_status_completedAt` index on sessions.

## Rate limits, usage and quotas

- **Rate limits (Upstash Redis).** Off by default. Set `RATE_LIMIT_ENABLED=true` plus `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (create a free Redis database at [upstash.com](https://upstash.com); the app will not start with the flag on and either value missing). Per user: 20 graded answers a minute (`/turns`, `/code-analysis`), 60 voice requests a minute (both TTS routes), and 3 open interviews at once (pending, generating, ready or live, touched in the last 2 hours). Over a limit the API answers 429 with a `Retry-After` header. If Upstash is unreachable requests are allowed and a warning is logged.
- **Monthly quota (MongoDB).** Always on; `QUOTA_ENABLED=false` switches it off for local development. Each created interview counts once; free = 3 a month, pro = unlimited (there is no billing yet, so everyone is free). The month follows India time and resets at 00:00 on the 1st. Answers 429 `quota_exceeded` when used up; the dashboard shows what is left. Plans and limits are in `src/modules/billing/quota.ts`.
- **Usage ledger.** Every successful LLM, speech-to-text and text-to-speech call is written to the `usageledgers` collection with provider, model, units (tokens, audio seconds or characters), latency and an estimated cost in USD, never any prompt or candidate text. Prices are estimates kept in `src/modules/billing/pricing.ts`; check them against the providers' price pages. Sum `costUsd` by `sessionId` to see what one interview cost.

After pulling this change run `pnpm db:indexes` once to create the new ledger index.

## Auth (Clerk)

Sign-in is Clerk with email and password (email verification code at sign-up). The sign-in and sign-up pages are Clerk's own components, so the methods offered are whatever is enabled in the Clerk dashboard; the app depends on no Google account data. Pages `/dashboard`, `/interview`, `/report`, `/profile` and `/onboarding` are protected by `src/proxy.ts`; API routes use the guards in `src/lib/auth/guards.ts` and answer JSON 401/403/404. A server layout sends users whose profile has `onboardingCompleted: false` to `/onboarding`.

1. In the [Clerk dashboard](https://dashboard.clerk.com) create an application and, under *User & authentication*, turn on **Email address** (with *Email verification code*) and **Password**, and turn **Google** off under *SSO connections*. To offer Google later, enable it there (development uses Clerk's shared credentials; for production create a Google Cloud OAuth client, paste its client ID and secret into *SSO connections > Google* and add the redirect URI Clerk shows). Keep email verification on: without it anyone can register with someone else's address.
2. Copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from *API keys* into `.env.local`. Keep `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login` and `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/signup`.
3. Webhook: *Webhooks > Add endpoint* with URL `https://<host>/api/webhooks/clerk`, subscribed to `user.created`, `user.updated`, `user.deleted`. Put its signing secret in `CLERK_WEBHOOK_SIGNING_SECRET`.
4. Locally, expose the dev server with a tunnel (for example `ngrok http 3000`) and use its URL for the endpoint; the dashboard's *Testing* tab can send sample events. Without a tunnel the profile is created on first visit by `getOrCreateProfile` (the webhook is still needed for updates and deletes).

## File storage (Amazon S3)

Resumes are uploaded in two steps: `POST /api/v1/resumes/upload-url` (the server picks the key `resumes/<userId>/<uuid>.pdf`) and then a direct `PUT` to a presigned URL (5 minutes, content type and length signed). With `STORAGE_DRIVER=local` (default) the same flow uses `PUT /api/v1/resumes/<id>/file` and files go to `LOCAL_UPLOAD_DIR`; no AWS account is needed.

The bucket is defined in [`infra/`](infra) (AWS CDK, region `ap-south-1`): private, versioned, SSE-KMS, HTTPS only, CORS for the origins you list, `recordings/` expire after 30 days, and an IAM user `intervr-local-dev` limited to `resumes/` and `recordings/`. Everything is tagged `project=intervr`.

```bash
cd infra && npm install
npx cdk diff   --profile <admin-profile>            # preview
npx cdk bootstrap aws://<account>/ap-south-1 --profile <admin-profile>   # once per account/region
npx cdk deploy IntervrStorage --profile <admin-profile>
# Allow another browser origin (for example production):
npx cdk deploy IntervrStorage -c allowedOrigins=http://localhost:3000,https://app.example.com --profile <admin-profile>
```

To use S3 locally, create an access key for the dev user and store it in its own CLI profile (never in the repo):

```bash
aws iam create-access-key --user-name intervr-local-dev --profile <admin-profile>
aws configure --profile intervr-app          # paste the key, region ap-south-1
```

Then set in `.env.local`: `STORAGE_DRIVER=s3`, `S3_BUCKET=<BucketName output>`, `AWS_REGION=ap-south-1`, `AWS_PROFILE=intervr-app`. In AWS, leave `AWS_PROFILE` unset and give the app an IAM role instead.

On a host that reserves the `AWS_*` variable names (Vercel) there is no role and `AWS_ACCESS_KEY_ID` cannot be set. Put an access key for a least-privilege IAM user (for example `intervr-local-dev`, limited to `resumes/` and `recordings/`) in `APP_AWS_ACCESS_KEY_ID` and `APP_AWS_SECRET_ACCESS_KEY` (both or neither), and set `APP_AWS_REGION=ap-south-1`, because such hosts set `AWS_REGION` to their own region. The S3, SES and SQS clients use these when present (`src/lib/aws-config.ts`).

## Privacy, consent and your data

- **Consent before camera and microphone.** The dashboard and the interview room show a notice and make no `getUserMedia` call until it is accepted. The server stores each acceptance in `consents` (kind, version, time) and enforces it: `POST /sessions` answers 403 `consent_required` without a current `camera_mic` consent, and finishing onboarding answers 409 `terms_required` without a current `terms` consent (the onboarding form has a required Terms and Privacy checkbox). To ask everyone again after changing the text, bump `CONSENT_VERSIONS` in `src/modules/consent/schemas.ts`.
- **Privacy policy and terms** are at `/privacy` and `/terms`. They are **drafts** with `[placeholders]` (company, contact, grievance officer, governing court) and a banner saying so; have them reviewed before launch, check each statement against what you actually run (retention, encryption, processors) and remove the banner. Their version line shows the same `CONSENT_VERSIONS` value.
- **Export.** Profile page, *Download my data*, or `GET /api/v1/me/export`: profile, resume details (with a 5-minute download link per resume file on S3), interviews with answers and grading, reports, integrity events, usage and consents. Internal fields (storage keys, the hidden answer outline, idempotency and audio keys) are left out. Limited to 5 an hour per user when `RATE_LIMIT_ENABLED=true`.
- **Delete.** Profile page, *Delete account* (type DELETE), or `DELETE /api/v1/me` with `{ "confirm": "DELETE" }`. It deletes the user's documents, then their files, then the Clerk user last, so a failed step is a retryable 502 `account_delete_incomplete` and the person can still sign in to retry. Every step is safe to repeat, and the Clerk `user.deleted` webhook runs the same cleanup again.

After pulling this change run `pnpm db:indexes` once (new `consents` index).

## Monitoring, analytics and health

- **Errors (Sentry).** Off unless `SENTRY_DSN` (server) and `NEXT_PUBLIC_SENTRY_DSN` (browser) are set; a DSN is not a secret, use the same value for both. Sentry 11 collects cookies, headers, request bodies and query strings by default, so `src/lib/sentry-options.ts` switches every category off (checked at build time against the SDK) and `src/lib/sentry-scrub.ts` strips what is left. Events carry the error, its stack and the Clerk user id only: no replay, no tracing, no console output. Browser events go through `/monitoring` on your own domain. Set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` on the deploy to upload source maps. The AWS Lambda workers are not covered yet.
- **Funnel (PostHog).** Off unless `NEXT_PUBLIC_POSTHOG_KEY` is set; `NEXT_PUBLIC_POSTHOG_HOST` is your project's region (for example `https://eu.i.posthog.com`). Four events only: `signup_completed`, `interview_started`, `interview_completed`, `report_viewed`, each with an allowlist of non-text properties (`src/lib/analytics.ts`). No cookies or local storage, no autocapture, page views or session replay; the person is the Clerk id, never a name or email. Requests go through `/ingest` on your own domain. In PostHog, build the funnel under *Product analytics > New insight > Funnel* with the steps `signup_completed` > `interview_started` > `report_viewed`.
- **Health.** `GET /api/health` pings MongoDB (2 s limit) and answers 200 `{ "status": "ok" }` or 503 `{ "status": "degraded" }` with no error text; point your uptime monitor or load balancer at it. `HEAD /api/health` is a cheap liveness check that does not touch the database.

## End-to-end smoke test (Playwright)

`pnpm e2e` starts the app on port 3100 against an in-memory MongoDB with every AI and voice call mocked (`AI_MOCKS=true`, refused in production), so it costs nothing and never touches real data or keys. The public tests (health, legal pages, signed-out redirect, API 401) always run. The signed-in test signs in with a Clerk testing token, finishes onboarding, accepts the camera/microphone notice, answers five questions by typing and checks the report (mock score 78, Hire).

One-time setup for the signed-in test:

1. In a Clerk **development** instance create a user (any email, for example `e2e@example.com`). No password is needed: the test signs in through Clerk's backend API.
2. Put `E2E_CLERK_USER_EMAIL=<that email>` in `.env.local`. By default the app's own `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` are used; set `E2E_CLERK_PUBLISHABLE_KEY` and `E2E_CLERK_SECRET_KEY` to use a separate instance.
3. `pnpm e2e:install` (downloads Chromium), then `pnpm e2e`. It can run next to `pnpm dev`: the e2e server builds into `.next-e2e`.

In CI the `e2e` job runs only when the repository secrets `E2E_CLERK_PUBLISHABLE_KEY`, `E2E_CLERK_SECRET_KEY` and `E2E_CLERK_USER_EMAIL` exist (it needs a development instance, never production keys).

## Environment variables

Every variable is listed with a placeholder in [`.env.example`](.env.example) and described in PRD section 9. Never commit `.env*` files other than `.env.example`.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | Run the unit tests (`node:test` via `tsx`) |
| `pnpm e2e:install` / `pnpm e2e` | Install Chromium for Playwright / run the end-to-end smoke test |

## Git LFS for avatar models

The `.glb` files in `public/models/` are tracked with Git LFS (see `.gitattributes`). After cloning, run `git lfs install && git lfs pull`.

## Interviewer selection

The dashboard offers Michael (male) and Bella (female), with matching voices. The choice is saved on the interview session, so resumed interviews keep their interviewer. Your last choice is also remembered on this device. Older sessions default to Michael.

Visit `/interviewer-preview` to switch between both characters and check their speech, facial poses and movement without starting a monitored interview.
