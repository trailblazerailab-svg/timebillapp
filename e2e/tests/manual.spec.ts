import { expect, test } from '@playwright/test';
import { combo, fillNames, listbox, reset } from './helpers';

test.beforeEach(async ({ request }) => reset(request));

test.describe('manual entry', () => {
  test('free-typed client, project, task are saved and appear in the dropdowns, narrowed', async ({ page }) => {
    await page.goto('/#/manual');
    await fillNames(page, 'Zeta Corp', 'Portal', 'Build', '100');
    await expect(page.getByText('New client. It will be saved to your list.')).toBeVisible();
    await page.getByLabel('Start').fill('09:00');
    await page.getByLabel('End').fill('10:30');
    await expect(page.getByTestId('duration')).toHaveText('1h 30m');
    await expect(page.getByTestId('amount')).toHaveText('$150.00');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Entry saved. The new names are in your lists.')).toBeVisible();

    // A second client with its own project, so narrowing is observable.
    await fillNames(page, 'Other Co', 'Misc', 'Chores', '50');
    await page.getByLabel('Start').fill('11:00');
    await page.getByLabel('End').fill('12:00');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Entry saved. The new names are in your lists.')).toBeVisible();

    // Form was reset: client list offers both clients.
    await page.getByRole('button', { name: 'Show client list' }).click();
    await expect(listbox(page, 'Client').getByRole('option')).toHaveText(['Other Co', 'Zeta Corp']);
    await listbox(page, 'Client').getByRole('option', { name: 'Zeta Corp' }).click();
    await expect(combo(page, 'Client')).toHaveValue('Zeta Corp');

    // Projects narrowed to the chosen client.
    await page.getByRole('button', { name: 'Show project list' }).click();
    await expect(listbox(page, 'Project').getByRole('option')).toHaveText(['Portal']);
    await listbox(page, 'Project').getByRole('option', { name: 'Portal' }).click();

    // Tasks narrowed to the project; picking the existing task fills its stored rate.
    await page.getByRole('button', { name: 'Show task list' }).click();
    await expect(listbox(page, 'Task').getByRole('option')).toHaveText(['Build']);
    await listbox(page, 'Task').getByRole('option', { name: 'Build' }).click();
    await expect(page.getByLabel('Hourly rate for this task')).toHaveValue('100');

    // A brand-new client has an empty project list.
    await combo(page, 'Client').fill('Brand New Ltd');
    await page.getByRole('button', { name: 'Show project list' }).click();
    await expect(page.getByText('Nothing saved yet. Type a new project.')).toBeVisible();
  });

  test('typing an existing task name (any case) fills its rate; entry is listed in Entries', async ({ page }) => {
    await page.goto('/#/manual');
    await fillNames(page, 'Zeta Corp', 'Portal', 'Build', '120');
    await page.getByLabel('Start').fill('08:00');
    await page.getByLabel('End').fill('09:00');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible();

    await combo(page, 'Client').fill('zeta corp');
    await combo(page, 'Project').fill('PORTAL');
    await combo(page, 'Task').fill('build');
    await expect(page.getByLabel('Hourly rate for this task')).toHaveValue('120');

    await page.getByRole('link', { name: 'Entries' }).click();
    const row = page.locator('.entry', { hasText: 'Zeta Corp / Portal' });
    await expect(row).toContainText('Build');
    await expect(row).toContainText('1h');
    await expect(row).toContainText('$120.00');
    await expect(row).toContainText('08:00 to 09:00');
  });

  test('validation errors', async ({ page }) => {
    await page.goto('/#/manual');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Enter a client.')).toBeVisible();
    await expect(page.getByText('Enter a project.')).toBeVisible();
    await expect(page.getByText('Enter a task.')).toBeVisible();
    await expect(page.getByText('Enter an hourly rate for a billable task.')).toBeVisible();
    await expect(page.getByText('Enter a date, start and end time.')).toBeVisible();

    await fillNames(page, 'Zeta', 'P', 'T', '-5');
    await page.getByLabel('Start').fill('10:00');
    await page.getByLabel('End').fill('09:00');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Hourly rate must be zero or more.')).toBeVisible();
    await expect(page.getByText('End time must be after start time.')).toBeVisible();

    // Nothing was saved.
    await page.getByRole('link', { name: 'Entries' }).click();
    await expect(page.getByText('No entries in the last 60 days')).toBeVisible();
  });

  test('non-billable entry needs no rate', async ({ page }) => {
    await page.goto('/#/manual');
    await fillNames(page, 'Zeta', 'P', 'Admin');
    await combo(page, 'Task').press('Escape'); // close the suggestion popup that covers the toggle
    await page.getByRole('switch', { name: 'Billable' }).click();
    await expect(page.getByLabel('Hourly rate for this task')).toHaveCount(0);
    await page.getByLabel('Start').fill('10:00');
    await page.getByLabel('End').fill('10:45');
    await page.getByRole('button', { name: 'Save entry' }).click();
    await expect(page.getByText('Entry saved.')).toBeVisible();
    await page.getByRole('link', { name: 'Entries' }).click();
    await expect(page.locator('.entry', { hasText: 'Admin' })).toContainText('Non-billable');
  });

  test.describe('in New York time', () => {
    test.use({ timezoneId: 'America/New_York' });
    test('date and time inputs are local time, stored as UTC', async ({ page, request }) => {
      await page.goto('/#/manual');
      await fillNames(page, 'Zeta', 'P', 'T', '60');
      await page.getByLabel('Date').fill('2026-12-09');
      await page.getByLabel('Start').fill('09:00');
      await page.getByLabel('End').fill('10:00');
      await page.getByRole('button', { name: 'Save entry' }).click();
      await expect(page.getByText('Entry saved.')).toBeVisible();
      const { entries } = await (await request.get('/api/entries')).json();
      expect(entries).toHaveLength(1);
      expect(entries[0].startAt).toBe('2026-12-09T14:00:00.000Z'); // EST = UTC-5
      expect(entries[0].endAt).toBe('2026-12-09T15:00:00.000Z');
      await page.getByRole('link', { name: 'Entries' }).click();
      await expect(page.locator('.entry', { hasText: 'Zeta' })).toContainText('09:00 to 10:00');
    });
  });
});
