// Loaded by `pnpm test` (--import). Gives the validated env (src/lib/env.ts)
// harmless dummy values for the variables the app requires, without
// overriding anything already set in the shell or CI.
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/intervr-test";
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ??= "pk_test_Y2xlcmsuZXhhbXBsZS5jb20k";
process.env.CLERK_SECRET_KEY ??= "sk_test_placeholder";
process.env.LOG_LEVEL ??= "silent"; // keep test output readable
