// Dev server using .env: files go to Amazon S3. Run: pnpm dev:aws
import { startDevServer } from "./lib/dev-server.mjs";

startDevServer("aws");
