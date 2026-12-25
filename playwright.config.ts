import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 900 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? {
          executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
          args: [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--no-zygote",
          ],
        }
      : undefined,
  },
  webServer: [
    {command:"npm run server",url:"http://127.0.0.1:8787/health",
      env:{SQUARE_ROOM_FILE:":memory:",PORT:"8787"},reuseExistingServer:false,timeout:30000},
    {command:"npm run build && vite preview --host 127.0.0.1 --port 4173",
      env:{VITE_MULTIPLAYER_URL:"http://127.0.0.1:8787/api"},
      url:"http://127.0.0.1:4173",reuseExistingServer:false,timeout:60000},
    // Separate dev instance with no persistent endpoint: exercise the actual
    // direct PeerJS fallback without contacting public matchmaking services.
    {command:"vite --host 127.0.0.1 --port 4174",
      env:{VITE_MULTIPLAYER_URL:""},url:"http://127.0.0.1:4174",reuseExistingServer:false,timeout:30000},
  ],
});
