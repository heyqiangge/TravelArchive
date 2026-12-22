import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// 5174 的应用由 scripts/verify.sh 连接测试数据库并配置专用上传目录。
export default defineConfig({
  testDir: './tests',
  testMatch: 'flows.spec.ts',
  outputDir: '.local/test-results',
  reporter: 'list',
  workers: 1,
  timeout: 240000,
  expect: { timeout: 95000 },
  use: {
    baseURL: 'http://127.0.0.1:5174',
    browserName: 'chromium',
    channel: existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
      ? 'chrome'
      : undefined,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    actionTimeout: 45000,
    navigationTimeout: 90000,
  },
})
