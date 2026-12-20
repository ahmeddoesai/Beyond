import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  testMatch: "**/*.pw.ts",
  use: {
    baseURL:'http://127.0.0.1:4188',
    channel:'chrome',
    reducedMotion:'reduce',
    launchOptions: { args: ['--use-fake-device-for-media-stream'] },
    screenshot:'only-on-failure',
  },
  workers:2,
  webServer: {
    command:'npm run preview -- --port 4188 --strictPort',
    url:'http://127.0.0.1:4188',
    reuseExistingServer:!process.env.CI,
  },
})
