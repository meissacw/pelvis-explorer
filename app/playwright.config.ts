import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the production builds:
 *   hosted PWA  → `vite preview` on :4173 (app/dist)
 *   single file → file:// app/dist-single/pelvis-explorer.html
 * WebGL runs on SwiftShader in headless Chromium.
 */
const chromiumArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000, // cut views are slow on the software renderer
  expect: { timeout: 15_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  fullyParallel: false,
  updateSnapshots: 'missing',
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 820 }, launchOptions: { args: chromiumArgs } } },
    { name: 'pixel7', use: { ...devices['Pixel 7'], launchOptions: { args: chromiumArgs } } },
    { name: 'iphone14', use: { ...devices['iPhone 14'] }, testIgnore: /offline|single-file|a11y/ },
  ],
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
