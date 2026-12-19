import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 8000 },
  reporter: 'list',
  use: {
    actionTimeout: 8000,
    channel: process.env.JING_BROWSER || 'chrome',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    viewport: { width: 1440, height: 920 },
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
  },
})
