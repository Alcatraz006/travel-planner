import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,
  testDir:"./tests/discovery-e2e",
  use:{...base.use,baseURL:"http://127.0.0.1:4319"},
  webServer:{
    command:"pnpm exec next dev --hostname 127.0.0.1 --port 4319",
    url:"http://127.0.0.1:4319",
    reuseExistingServer:false,
    timeout:90_000,
    env:{ROUTE_PROVIDER:"mock",NEXT_TELEMETRY_DISABLED:"1",CATALOG_MODE:"local-review",AUTH_MODE:"local-mock",APP_BASE_URL:"http://127.0.0.1:4319"},
  },
});
