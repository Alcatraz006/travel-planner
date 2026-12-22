import {defineConfig} from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,testDir:"./tests/pwa-e2e",fullyParallel:false,
  use:{...base.use,baseURL:"http://127.0.0.1:4329",serviceWorkers:"allow",trace:"off"},
  webServer:{command:"pnpm exec next dev --hostname 127.0.0.1 --port 4329",url:"http://127.0.0.1:4329",reuseExistingServer:false,timeout:90000,
    env:{ROUTE_PROVIDER:"mock",NEXT_TELEMETRY_DISABLED:"1",CATALOG_MODE:"local-review",AUTH_MODE:"local-mock",PWA_MODE:"local-mock",APP_BASE_URL:"http://127.0.0.1:4329"}},
});
