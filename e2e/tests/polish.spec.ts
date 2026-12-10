import { expect, test } from '@playwright/test';
import { addEntry, combo, fillNames, freezeDate, reset } from './helpers';

test.beforeEach(async ({ request }) => reset(request, true));

test.describe('combo box popups never hide the toggle', () => {
  test('manual: a new task name opens no popup, so Billable is clickable at once', async ({ page }) => {
    await page.goto('/#/manual');
    await fillNames(page, 'Northwind Studio', 'Website Redesign', 'Brand new task');
    await expect(page.getByText('New task. It will be saved to your list.')).toBeVisible();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await page.getByRole('switch', { name: 'Billable' }).click(); // no Escape needed
    await expect(page.getByRole('switch', { name: 'Billable' })).toHaveAttribute('aria-checked', 'false');
  });

  test('manual: a matching list closes on Tab, Enter and click away', async ({ page }) => {
    await page.goto('/#/manual');
    const toggle = page.getByRole('switch', { name: 'Billable' });
    await combo(page, 'Client').fill('Northwind Studio');
    await combo(page, 'Project').fill('Website Redesign');
    const task = combo(page, 'Task');
    await task.fill('De');
    await expect(page.getByRole('listbox', { name: 'Task suggestions' })).toBeVisible();
    await task.press('Tab');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(toggle).toBeFocused();

    await task.fill('D');
    await expect(page.getByRole('listbox', { name: 'Task suggestions' })).toBeVisible();
    await task.press('Enter');
    await expect(page.getByRole('listbox')).toHaveCount(0);

    await task.fill('Des');
    await expect(page.getByRole('listbox', { name: 'Task suggestions' })).toBeVisible();
    await page.getByRole('heading', { name: 'Manual entry' }).click();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  test('client and project fields close the same way', async ({ page }) => {
    await page.goto('/#/manual');
    for (const name of ['Client', 'Project'] as const) {
      await combo(page, name).fill('N');
      await combo(page, name).press('Tab');
      await expect(page.getByRole('listbox')).toHaveCount(0);
    }
    await combo(page, 'Client').fill('Brand New Co');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(page.getByText('New client. It will be saved to your list.')).toBeVisible();
  });

  test('timer screen: the toggle after the task field is reachable', async ({ page }) => {
    await page.goto('/#/timer');
    await fillNames(page, 'Northwind Studio', 'Website Redesign', 'Brand new task');
    await page.getByRole('switch', { name: 'Billable' }).click();
    await expect(page.getByRole('switch', { name: 'Billable' })).toHaveAttribute('aria-checked', 'false');
    await combo(page, 'Task').fill('De');
    await combo(page, 'Task').press('Tab');
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });
});

test.describe('report period switching', () => {
  test('Weekly after paging months shows the week of the same day, or today in the current month', async ({ page }) => {
    await freezeDate(page); // Fri 11 Dec 2026
    await page.goto('/#/report');
    await page.getByRole('radio', { name: 'Monthly' }).click();
    await page.getByRole('button', { name: 'Previous period' }).click();
    await expect(page.locator('.period-label')).toHaveText('November 2026');
    await page.getByRole('radio', { name: 'Weekly' }).click();
    await expect(page.locator('.period-label')).toHaveText('Mon 9 Nov to Sun 15 Nov 2026'); // contains 11 Nov
    await page.getByRole('radio', { name: 'Monthly' }).click();
    await page.getByRole('button', { name: 'Next period' }).click();
    await page.getByRole('radio', { name: 'Weekly' }).click();
    await expect(page.locator('.period-label')).toHaveText('Mon 7 Dec to Sun 13 Dec 2026'); // today's week
  });
});

test.describe('entries range', () => {
  test('older entries are reachable through the range selector', async ({ page, request }) => {
    await reset(request);
    await freezeDate(page); // 11 Dec 2026
    await addEntry(request, { client: 'Old Co', project: 'P', task: 'Ten days ago', startAt: '2026-12-01T09:00:00.000Z', endAt: '2026-12-01T10:00:00.000Z' });
    await addEntry(request, { client: 'Old Co', project: 'P', task: 'Eighty days ago', startAt: '2026-09-22T09:00:00.000Z', endAt: '2026-09-22T10:00:00.000Z' });
    await addEntry(request, { client: 'Old Co', project: 'P', task: 'Last year', startAt: '2025-01-10T09:00:00.000Z', endAt: '2025-01-10T10:00:00.000Z' });
    await page.goto('/#/entries');
    const range = page.getByRole('combobox', { name: 'Show' });
    await expect(range).toHaveValue('60d');
    await expect(page.getByText('Ten days ago')).toBeVisible();
    await expect(page.getByText('Eighty days ago')).toHaveCount(0);
    await range.selectOption('Last 30 days');
    await expect(page.getByText('Ten days ago')).toBeVisible();
    await range.selectOption('Last 6 months');
    await expect(page.getByText('Eighty days ago')).toBeVisible();
    await expect(page.getByText('Last year')).toHaveCount(0);
    await range.selectOption('All time');
    await expect(page.getByText('Last year')).toBeVisible();
    await expect(page.getByText('Showing 3 of 3 entries')).toBeVisible();
  });
});

test.describe('backup and PWA', () => {
  test('Download backup link downloads the database', async ({ page }) => {
    await page.goto('/#/timer');
    await expect(page.getByText(/copy of your whole TimeBill database/)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download backup' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^timebill-backup-.*\.db$/);
  });

  test('manifest, icons and head tags are served', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    expect(href).toBe('/manifest.webmanifest');
    await expect(page.locator('meta[name=theme-color]').first()).toHaveAttribute('content', '#1F5F82');
    const res = await request.get(href!);
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m).toMatchObject({ name: 'TimeBill', short_name: 'TimeBill', display: 'standalone' });
    for (const icon of m.icons) {
      const r = await request.get(icon.src);
      expect(r.status(), icon.src).toBe(200);
      expect(r.headers()['content-type']).toContain('image/png');
    }
  });

  test('service worker registers, caches the shell and never caches /api', async ({ page }) => {
    await page.goto('/#/timer');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.goto('/#/report');
    await expect(page.locator('.stat-value').first()).toBeVisible();
    const keys = await page.evaluate(async () => {
      const out: string[] = [];
      for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(new URL(r.url).pathname);
      return out;
    });
    expect(keys).toContain('/');
    expect(keys.some((k) => k.startsWith('/assets/'))).toBe(true);
    expect(keys.filter((k) => k.startsWith('/api'))).toEqual([]);
  });

  test('offline: the shell still loads from the cache and API errors are explained', async ({ page, context }) => {
    await page.goto('/#/timer');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByText(/Cannot reach the server/).first()).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe('overlap rule on manual entries', () => {
  test('manual screen shows the overlap message next to the time fields', async ({ page, request }) => {
    await reset(request);
    await addEntry(request, { client: 'Zeta', project: 'P', task: 'T', startAt: '2026-12-09T09:00:00.000Z', endAt: '2026-12-09T10:00:00.000Z' });
    await page.goto('/#/manual');
    await fillNames(page, 'Zeta', 'P', 'Other', '50');
    await page.getByLabel('Date').fill('2026-12-09');
    await page.getByLabel('Start').fill('09:30');
    await page.getByLabel('End').fill('10:30');
    await page.getByRole('button', { name: 'Save entry' }).click();
    const alert = page.getByRole('alert').filter({ hasText: 'overlap another entry' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Overlaps entry');
    await expect(page.getByText('Entry saved.')).toHaveCount(0);
    // Fix the times and it saves.
    await page.getByLabel('Start').fill('10:00');
    await page.getByLabel('End').fill('11:00');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test('entries edit form shows the overlap message', async ({ page, request }) => {
    await reset(request);
    await freezeDate(page);
    await addEntry(request, { client: 'Zeta', project: 'P', task: 'First', startAt: '2026-12-09T09:00:00.000Z', endAt: '2026-12-09T10:00:00.000Z' });
    await addEntry(request, { client: 'Zeta', project: 'P', task: 'Second', startAt: '2026-12-09T11:00:00.000Z', endAt: '2026-12-09T12:00:00.000Z' });
    await page.goto('/#/entries');
    await page.getByRole('button', { name: 'Edit Second entry' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Start').fill('09:30');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog.getByRole('alert')).toContainText('overlap another entry');
    await expect(dialog).toBeVisible();
  });
});

test.describe('colour schemes', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`screenshots in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await freezeDate(page);
      await page.setViewportSize({ width: 1280, height: 900 });
      const shot = (n: string) => page.screenshot({ path: `screenshots/${n}-${scheme}.png`, fullPage: true });
      await page.goto('/#/timer');
      await page.waitForSelector('.ring');
      await shot('scheme-timer');
      await page.goto('/#/manual');
      await fillNames(page, 'Northwind Studio', 'Website Redesign', 'De');
      await shot('scheme-manual');
      await page.goto('/#/entries');
      await page.locator('.entry').first().waitFor();
      await shot('scheme-entries');
      await page.goto('/#/report');
      await page.waitForSelector('.stat');
      await shot('scheme-report');
      await page.getByRole('button', { name: 'Generate invoice for Alder and Finch' }).click();
      await page.getByRole('dialog').waitFor();
      await shot('scheme-invoice');
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe(scheme === 'dark' ? 'rgb(14, 26, 35)' : 'rgb(234, 243, 248)');
    });
  }

  test('print stays light even in a dark scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', media: 'print' });
    await page.goto('/#/report');
    await page.locator('.stat-value').first().waitFor();
    const colors = await page.evaluate(() => {
      const cs = (el: Element) => getComputedStyle(el);
      return { body: cs(document.body).backgroundColor, ink: cs(document.body).color, card: cs(document.querySelector('.stat')!).backgroundColor, label: cs(document.querySelector('.stat-label')!).color };
    });
    expect(colors.body).toBe('rgb(255, 255, 255)');
    expect(colors.card).toBe('rgb(255, 255, 255)');
    expect(colors.label).toBe('rgb(104, 128, 143)'); // light-theme muted, readable on white
  });
});
