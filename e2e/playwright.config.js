const { defineConfig } = require('@playwright/test');
const { execSync } = require('child_process');

// 浏览器探测：优先 PLAYWRIGHT_CHROMIUM_PATH，否则系统预装 chromium/chrome
function detectChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  try {
    const p = execSync(
      'command -v chromium-browser || command -v google-chrome-stable || command -v google-chrome || command -v chromium',
      { encoding: 'utf8' },
    ).trim();
    if (p) return p;
  } catch (e) {
    // 忽略探测失败
  }
  return undefined;
}

module.exports = defineConfig({
  testDir: './tests',
  timeout: 90000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:8081',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 20000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        launchOptions: {
          executablePath: detectChromium(),
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
        },
      },
    },
  ],
});
