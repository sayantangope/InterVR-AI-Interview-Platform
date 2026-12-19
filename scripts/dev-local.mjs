// Dev server using .env.local: files go to LOCAL_UPLOAD_DIR on disk, no AWS needed. Run: pnpm dev:local
import { startDevServer } from "./lib/dev-server.mjs";

startDevServer("local");
