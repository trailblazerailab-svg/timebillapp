import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const edge = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].some((p) => fs.existsSync(p));
const channel = edge ? 'msedge' : 'chrome';
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'timebill-e2e-')), 'e2e.db');
const PORT = 3123;

export default defineConfig({
  testDir: './tests',
  workers: 1, // one shared server and database; tests reset it themselves
  fullyParallel: false,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel,
    timezoneId: 'UTC',
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: {
    // Builds nothing: `npm run test` builds web first. Runs the real app (see test-server.ts).
    command: 'npx tsx test-server.ts',
    url: `http://127.0.0.1:${PORT}/api/config`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PORT: String(PORT), TIMEBILL_DB: dbFile },
  },
});
