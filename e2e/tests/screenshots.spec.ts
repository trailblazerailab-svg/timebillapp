import { test } from '@playwright/test';
import { fillNames, freezeDate, reset } from './helpers';

const sizes = [{ name: '1280', width: 1280, height: 900 }, { name: '390', width: 390, height: 844 }];

for (const s of sizes) {
  test(`screenshots at ${s.name}`, async ({ page, request }) => {
    await reset(request, true);
    await freezeDate(page);
    await page.setViewportSize({ width: s.width, height: s.height });
    const shot = (n: string, full = true) => page.screenshot({ path: `screenshots/${n}-${s.name}.png`, fullPage: full });

    await page.goto('/#/timer');
    await page.waitForSelector('.ring');
    await shot('timer');
    await page.getByRole('switch', { name: 'Pomodoro' }).click();
    await shot('timer-pomodoro');

    await page.goto('/#/manual');
    await fillNames(page, 'Northwind Studio', 'Website Redesign', 'Design', '85');
    await page.getByLabel('Start').fill('09:00');
    await page.getByLabel('End').fill('10:30');
    await page.getByRole('button', { name: 'Show task list' }).click();
    await shot('manual-dropdown');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await page.getByText('Entry saved.').waitFor();
    await page.getByRole('combobox', { name: 'Client' }).fill('Brand');
    await shot('manual');

    await page.goto('/#/report');
    await page.waitForSelector('.stat');
    await shot('report');
    if (s.width < 900) {
      await page.getByRole('button', { name: 'Filters' }).click();
      await shot('filters', false);
    } else {
      await page.getByRole('switch', { name: 'Show task detail' }).click();
      await shot('report-tasks');
    }
    if (s.width < 900) await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Generate invoice for Alder and Finch' }).click();
    await page.getByRole('dialog').waitFor();
    await shot('invoice-preview', false);
  });
}
