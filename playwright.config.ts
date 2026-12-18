import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"e2e",use:{baseURL:"http://localhost:3088",channel:process.env.PLAYWRIGHT_CHANNEL},webServer:{
  command:"npm start -- --hostname localhost --port 3088",url:"http://localhost:3088",reuseExistingServer:false,
  env:{DATABASE_URL:process.env.TEST_DATABASE_URL??"",REDIS_URL:process.env.TEST_REDIS_URL??"redis://localhost:6380/15"},
}});
