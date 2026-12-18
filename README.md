# InterVR - AI Interview Platform

AI mock-interview platform. A 3D avatar interviewer asks questions tailored to your resume, target role or a job description. You answer by voice or in a code editor, AI grades every answer, and a final report gives strengths, gaps, a hire recommendation and a trust score from proctoring signals.

## Features

- Resume upload and AI parsing into skills, experience and projects
- Interview setup: topic, difficulty, duration, tone and interviewer (Michael or Bella)
- Live interview with a lip-synced 3D avatar, voice answers (speech-to-text), text fallback and a Monaco code editor
- Per-answer grading, code analysis and a final report
- Integrity monitoring: tab switches, window blur, paste events, gaze and head pose, shown as indicators and never an automatic fail

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 + shadcn/ui, Vercel AI SDK with Gemini, AssemblyAI (STT), Unreal Speech (TTS), three.js / react-three-fiber (avatar), MediaPipe, Monaco.

**Target stack (migration in progress, see [docs/PRD.md](docs/PRD.md) sections 3-4):** MongoDB Atlas + Mongoose, Clerk (Google sign-in), and AWS for the rest (S3, CloudFront, SES, SQS + Step Functions + Lambda, Amplify Hosting, CloudWatch, CDK), region `ap-south-1`. Supabase has been removed: auth is Clerk and data is MongoDB. File storage is a local-disk driver (`STORAGE_DRIVER=local`) until S3 lands.

## Architecture

A modular monolith (Next.js) with server-only data access: the browser never talks to the database or storage directly. Background jobs run inline locally and on SQS + Lambda in AWS. Full details are in [docs/PRD.md](docs/PRD.md).

## Setup

Requires Node 20+ and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev                     # http://localhost:3000
```

## Auth (Clerk)

Sign-in is Clerk with Google only. Pages `/dashboard`, `/interview`, `/report`, `/profile` and `/onboarding` are protected by `src/proxy.ts`; API routes use the guards in `src/lib/auth/guards.ts` and answer JSON 401/403/404. A server layout sends users whose profile has `onboardingCompleted: false` to `/onboarding`.

1. In the [Clerk dashboard](https://dashboard.clerk.com) create an application and enable **Google** only (turn off email/password). Development uses Clerk's shared Google credentials. For production, create a Google Cloud OAuth client (Web), paste its client ID and secret into Clerk under *SSO connections > Google* (custom credentials), and add the authorised redirect URI that Clerk shows.
2. Copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from *API keys* into `.env.local`. Keep `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login` and `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/signup`.
3. Webhook: *Webhooks > Add endpoint* with URL `https://<host>/api/webhooks/clerk`, subscribed to `user.created`, `user.updated`, `user.deleted`. Put its signing secret in `CLERK_WEBHOOK_SIGNING_SECRET`.
4. Locally, expose the dev server with a tunnel (for example `ngrok http 3000`) and use its URL for the endpoint; the dashboard's *Testing* tab can send sample events. Without a tunnel the profile is created on first visit by `getOrCreateProfile` (the webhook is still needed for updates and deletes).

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

## Git LFS for avatar models

The `.glb` files in `public/models/` are tracked with Git LFS (see `.gitattributes`). After cloning, run `git lfs install && git lfs pull`.

## Interviewer selection

The dashboard offers Michael (male) and Bella (female), with matching voices. The choice is saved on the interview session, so resumed interviews keep their interviewer. Your last choice is also remembered on this device. Older sessions default to Michael.

Visit `/interviewer-preview` to switch between both characters and check their speech, facial poses and movement without starting a monitored interview.
