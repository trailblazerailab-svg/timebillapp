import { expect, test, type Locator } from '@playwright/test';
import { clientCard, freezeDate, reset } from './helpers';

test.beforeEach(async ({ page, request }) => {
  await reset(request, true);
  await freezeDate(page);
});

test.describe('print stylesheet', () => {
  test('hides nav, filters and controls, keeps the report', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/report');
    await expect(page.locator('.stat-value').first()).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Report filters' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /TimeBill report/ })).toBeHidden();

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await expect(page.getByText('TimeBill', { exact: true })).toBeHidden();
    await expect(page.getByRole('complementary', { name: 'Report filters' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Filters' })).toBeHidden();
    await expect(page.getByRole('radiogroup', { name: 'Report period' })).toBeHidden();
    await expect(page.getByRole('button', { name: /Generate invoice/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'TimeBill report: Mon 7 Dec to Sun 13 Dec 2026' })).toBeVisible();
    await expect(page.getByText('Status: all. Showing all projects.')).toBeVisible();
    await expect(page.locator('.stat-value').first()).toBeVisible();
    await expect(clientCard(page, 'Northwind Studio')).toBeVisible();
  });

  test('Print button calls window.print', async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__printed = 0;
      window.print = () => { (window as any).__printed++; };
    });
    await page.goto('/#/report');
    await page.getByRole('button', { name: 'Print' }).click();
    expect(await page.evaluate(() => (window as any).__printed)).toBe(1);
  });
});

test.describe('responsive', () => {
  test('phone 390: filters open as a sheet, no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/report');
    const aside = page.getByRole('complementary', { name: 'Report filters' });
    await expect(page.locator('.stat-value').first()).toBeVisible();
    await expect(aside).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Filters' }).click();
    await expect(aside).toBeVisible();
    const box = (await aside.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(388); // full-width sheet
    await aside.getByRole('checkbox', { name: 'Harbor Legal' }).uncheck();
    await aside.getByRole('button', { name: 'Done' }).click();
    await expect(aside).toBeHidden();
    await expect(page.getByRole('article', { name: 'Client Harbor Legal' })).toHaveCount(0);
  });

  test('desktop 1280: filters beside the report', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/#/report');
    const aside = page.getByRole('complementary', { name: 'Report filters' });
    await expect(aside).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filters' })).toBeHidden();
    const a = (await aside.boundingBox())!;
    const m = (await page.locator('.report-main').boundingBox())!;
    expect(a.x).toBeGreaterThanOrEqual(m.x + m.width - 1);
    expect(Math.abs(a.y - m.y)).toBeLessThan(40);
  });

  test('tap targets are at least 44px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const check = async (loc: Locator, label: string) => {
      const b = (await loc.boundingBox())!;
      expect(b.height, `${label} height`).toBeGreaterThanOrEqual(44);
      expect(b.width, `${label} width`).toBeGreaterThanOrEqual(44);
    };
    await page.goto('/#/timer');
    await check(page.getByRole('button', { name: 'Start timer' }), 'Start timer');
    await check(page.getByRole('switch', { name: 'Pomodoro' }), 'Pomodoro switch');
    await check(page.getByRole('link', { name: 'Manual entry' }), 'nav link');
    await page.goto('/#/manual');
    await check(page.getByRole('button', { name: 'Save entry' }), 'Save entry');
    await page.goto('/#/report');
    await check(page.getByRole('button', { name: 'Generate invoice for Northwind Studio' }), 'Generate invoice');
    await check(page.getByRole('button', { name: 'Filters' }), 'Filters');
    await check(page.getByRole('button', { name: 'Print' }), 'Print');
    await check(page.getByRole('button', { name: 'Next period' }), 'Next period');
    await page.getByRole('button', { name: 'Filters' }).click();
    await check(page.getByRole('button', { name: 'Select all' }), 'Select all');
    await check(page.locator('label.check', { hasText: 'Harbor Legal' }), 'checkbox row (label is the tap target)');
  });
});
