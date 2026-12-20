// Loaded by `pnpm test` (--import). Gives the validated env (src/lib/env.ts)
// harmless dummy values for the variables the app requires, without
// overriding anything already set in the shell or CI.
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/intervr-test";
process.env.COGNITO_USER_POOL_ID ??= "ap-south-1_placeholder";
process.env.COGNITO_CLIENT_ID ??= "placeholder-client-id";
process.env.COGNITO_CLIENT_SECRET ??= "placeholder-client-secret";
process.env.COGNITO_DOMAIN ??= "auth.example.test";
process.env.LOG_LEVEL ??= "silent"; // keep test output readable
