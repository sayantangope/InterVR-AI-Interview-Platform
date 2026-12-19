// Starts `next dev` in one of two modes, each driven by its own env file:
//   aws   -> .env        storage = Amazon S3 (private bucket, presigned uploads)
//   local -> .env.local  storage = files on disk (LOCAL_UPLOAD_DIR)
// Values from the chosen file are passed to Next.js as real environment
// variables, which beat anything Next.js would load from the other file or
// that was exported in your shell. Secrets are never printed.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const MODES = {
  aws: { file: ".env", label: "AWS (S3)", storage: "s3" },
  local: { file: ".env.local", label: "local disk", storage: "local" },
};

const STATIC_AWS_KEYS = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];

/**
 * Pure: decides what to pass to Next.js for a mode.
 * @param {"aws" | "local"} mode
 * @param {Record<string, string>} fileValues parsed content of the mode's env file
 * @param {string} [port]
 * @returns {{ overrides: Record<string, string>, problems: string[], warnings: string[] }}
 */
export function resolveDevEnv(mode, fileValues, port = "3000") {
  const m = MODES[mode];
  const overrides = { ...fileValues };
  const problems = [];
  const warnings = [];

  if (fileValues.STORAGE_DRIVER !== m.storage) {
    problems.push(`${m.file} must set STORAGE_DRIVER=${m.storage} (found ${fileValues.STORAGE_DRIVER ?? "nothing"}).`);
  }

  if (mode === "aws") {
    if (!fileValues.S3_BUCKET) problems.push(`${m.file} must set S3_BUCKET (the BucketName output of the IntervrStorage stack).`);
    if (!fileValues.AWS_REGION) problems.push(`${m.file} must set AWS_REGION (ap-south-1).`);
    if (fileValues.AWS_PROFILE) {
      // Static keys would compete with the profile; blank them so only the profile is used.
      for (const key of STATIC_AWS_KEYS) overrides[key] = "";
    } else {
      warnings.push("AWS_PROFILE is not set in .env, so the default AWS credential chain is used.");
    }
    if (port !== "3000") {
      warnings.push(`The bucket's CORS only allows http://localhost:3000, so browser uploads from port ${port} will be blocked.`);
    }
  }

  return { overrides, problems, warnings };
}

function die(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

/** @param {"aws" | "local"} mode */
export function startDevServer(mode) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const m = MODES[mode];
  const filePath = path.join(root, m.file);
  if (!existsSync(filePath)) die(`${m.file} not found in ${root}. Create it first (see .env.example).`);

  const fileValues = parseEnv(readFileSync(filePath, "utf8"));
  const port = fileValues.PORT || process.env.PORT || "3000";
  const { overrides, problems, warnings } = resolveDevEnv(mode, fileValues, port);
  if (problems.length) die(problems.join("\n  "));

  console.log(`\n  InterVR dev server: ${m.label} mode (${m.file})`);
  console.log(`  url      http://localhost:${port}`);
  console.log(`  storage  ${overrides.STORAGE_DRIVER}`);
  if (mode === "aws") {
    console.log(`  bucket   ${overrides.S3_BUCKET} (${overrides.AWS_REGION})`);
    console.log(`  profile  ${overrides.AWS_PROFILE || "(default credential chain)"}`);
  } else {
    console.log(`  folder   ${overrides.LOCAL_UPLOAD_DIR || ".local-uploads"}`);
  }
  for (const w of warnings) console.warn(`  warning  ${w}`);
  console.log("");

  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const child = spawn(process.execPath, [next, "dev", "-p", port], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, ...overrides },
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
