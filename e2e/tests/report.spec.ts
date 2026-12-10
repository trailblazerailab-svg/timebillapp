import { expect, test, type Page } from '@playwright/test';
import { addEntry, clientCard, expectTotals, freezeDate, reset, SEED_TOTALS, stat } from './helpers';

test.beforeEach(async ({ page, request }) => {
  await reset(request, true);
  await freezeDate(page);
});

const filters = (page: Page) => page.getByRole('complementary', { name: 'Report filters' });

test.describe('report', () => {
  test('seeded week numbers', async ({ page }) => {
    await page.goto('/#/report');
    await expect(page.locator('.period-label')).toHaveText('Mon 7 Dec to Sun 13 Dec 2026');
    await expectTotals(page, SEED_TOTALS);

    const nw = clientCard(page, 'Northwind Studio');
    await expect(nw).toContainText('15h 15m');
    await expect(nw).toContainText('$1,280.00');
    await expect(nw).toContainText('Billed $1,055.00 · Unbilled $225.00');
    await expect(nw.getByRole('button', { name: 'Generate invoice for Northwind Studio' })).toBeVisible();

    const hl = clientCard(page, 'Harbor Legal');
    await expect(hl).toContainText('6h');
    await expect(hl).toContainText('$420.00');
    await expect(hl).toContainText('All billed');

    const af = clientCard(page, 'Alder and Finch');
    await expect(af).toContainText('6h 5m'); // 125 min Pomodoro work (breaks excluded) + 2 x 2h
    await expect(af).toContainText('$456.25');
    await expect(af).toContainText('Billed $0.00 · Unbilled $456.25');
  });

  test('month view shows the same seeded data; prev and next period', async ({ page, request }) => {
    await addEntry(request, { client: 'Alder and Finch', project: 'Brand Refresh', task: 'Logo concepts', rate: 75, startAt: '2026-12-02T09:00:00.000Z', endAt: '2026-12-02T10:00:00.000Z' });
    await page.goto('/#/report');
    await expectTotals(page, SEED_TOTALS); // week unaffected by the 2 Dec entry

    await page.getByRole('radio', { name: 'Monthly' }).click();
    await expect(page.locator('.period-label')).toHaveText('December 2026');
    await expectTotals(page, { hours: '28h 20m', revenue: '$2,231.25', billed: '$1,475.00', unbilled: '$756.25' });

    await page.getByRole('button', { name: 'Previous period' }).click();
    await expect(page.locator('.period-label')).toHaveText('November 2026');
    await expect(page.getByText('No time tracked in this period for these filters.')).toBeVisible();
    await page.getByRole('button', { name: 'Next period' }).click();
    await expect(page.locator('.period-label')).toHaveText('December 2026');
    await expect(stat(page, 'Hours')).toHaveText('28h 20m');

    // Paging months keeps the day (today, 11 Dec, in the current month), so Weekly shows today's week.
    await page.getByRole('radio', { name: 'Weekly' }).click();
    await expect(page.locator('.period-label')).toHaveText('Mon 7 Dec to Sun 13 Dec 2026');
    await expectTotals(page, SEED_TOTALS);
    await page.getByRole('button', { name: 'Previous period' }).click();
    await expect(page.locator('.period-label')).toHaveText('Mon 30 Nov to Sun 6 Dec 2026');
    await expectTotals(page, { hours: '1h', revenue: '$75.00', billed: '$0.00', unbilled: '$75.00' });
    await page.getByRole('button', { name: 'Next period' }).click();
    await expect(page.locator('.period-label')).toHaveText('Mon 7 Dec to Sun 13 Dec 2026');
    await page.getByRole('button', { name: 'Next period' }).click();
    await expect(page.getByText('No time tracked in this period for these filters.')).toBeVisible();
  });

  test('client checkbox, Clear and Select all change totals', async ({ page }) => {
    await page.goto('/#/report');
    await expectTotals(page, SEED_TOTALS);
    await filters(page).getByRole('checkbox', { name: 'Harbor Legal' }).uncheck();
    await expectTotals(page, { hours: '21h 20m', revenue: '$1,736.25', billed: '$1,055.00', unbilled: '$681.25' });
    await expect(clientCard(page, 'Harbor Legal')).toHaveCount(0);

    await filters(page).getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('No projects selected.')).toBeVisible();
    await expect(filters(page).getByRole('checkbox', { name: 'Northwind Studio' })).not.toBeChecked();

    await filters(page).getByRole('button', { name: 'Select all' }).click();
    await expectTotals(page, SEED_TOTALS);

    // Project level: Website Redesign belongs to Northwind only.
    await filters(page).getByRole('checkbox', { name: 'Website Redesign' }).uncheck();
    await expectTotals(page, { hours: '12h 5m', revenue: '$876.25', billed: '$420.00', unbilled: '$456.25' });
  });

  test('indeterminate client checkbox when only some projects are selected', async ({ page, request }) => {
    await addEntry(request, { client: 'Northwind Studio', project: 'Retainer', task: 'Support', rate: 50, startAt: '2026-12-09T16:00:00.000Z', endAt: '2026-12-09T18:00:00.000Z' });
    await page.goto('/#/report');
    await expectTotals(page, { hours: '29h 20m', revenue: '$2,256.25', billed: '$1,475.00', unbilled: '$781.25' });
    const nw = filters(page).getByRole('checkbox', { name: 'Northwind Studio' });
    await expect(nw).toHaveJSProperty('indeterminate', false);
    await filters(page).getByRole('checkbox', { name: 'Retainer' }).uncheck();
    await expect(nw).toHaveJSProperty('indeterminate', true);
    await expectTotals(page, SEED_TOTALS);
    // Checking the indeterminate client selects everything under it again.
    await nw.check();
    await expect(nw).toHaveJSProperty('indeterminate', false);
    await expect(filters(page).getByRole('checkbox', { name: 'Retainer' })).toBeChecked();
    await expect(stat(page, 'Hours')).toHaveText('29h 20m');
    // Unchecking the client clears all its projects.
    await nw.uncheck();
    await expect(filters(page).getByRole('checkbox', { name: 'Retainer' })).not.toBeChecked();
    await expectTotals(page, { hours: '12h 5m', revenue: '$876.25', billed: '$420.00', unbilled: '$456.25' });
  });

  test('status filter and task detail toggle', async ({ page }) => {
    await page.goto('/#/report');
    await filters(page).getByRole('radio', { name: 'Billed', exact: true }).click();
    await expectTotals(page, { hours: '18h', revenue: '$1,475.00', billed: '$1,475.00', unbilled: '$0.00' });
    await filters(page).getByRole('radio', { name: 'Unbilled' }).click();
    await expectTotals(page, { hours: '9h 20m', revenue: '$681.25', billed: '$0.00', unbilled: '$681.25' });
    await filters(page).getByRole('radio', { name: 'All' }).click();
    await expectTotals(page, SEED_TOTALS);

    await expect(page.locator('.task-rows')).toHaveCount(0);
    await filters(page).getByRole('switch', { name: 'Show task detail' }).click();
    const nw = clientCard(page, 'Northwind Studio');
    await expect(nw.locator('.task-rows li')).toHaveCount(3);
    const design = nw.locator('.task-rows li', { hasText: 'Design' });
    await expect(design).toContainText('5h'); // 3.5h + 1.5h
    await expect(design).toContainText('$425.00'); // at $85
    await expect(nw.locator('.task-rows li', { hasText: 'Kickoff call' })).toContainText('non-billable');
    await expect(nw.locator('.task-rows li', { hasText: 'Kickoff call' })).toContainText('$0.00');
  });

  test('projects filter works as repeated and comma separated query params', async ({ request }) => {
    const { clients } = await (await request.get('/api/lookups')).json();
    const keys: string[] = clients.flatMap((c: any) => c.projects.map((p: any) => `${c.id}:${p.id}`));
    expect(keys).toHaveLength(3);
    const base = 'period=week&date=2026-12-10&tz=UTC';
    const repeated = await (await request.get(`/api/reports?${base}&projects=${keys[0]}&projects=${keys[1]}`)).json();
    const comma = await (await request.get(`/api/reports?${base}&projects=${keys[0]},${keys[1]}`)).json();
    const encoded = await (await request.get(`/api/reports?${base}&projects=${encodeURIComponent(keys[0]!)}`)).json();
    expect(repeated.clients).toHaveLength(2);
    expect(comma.totals).toEqual(repeated.totals);
    expect(encoded.clients).toHaveLength(1);
    const bad = await request.get(`/api/reports?${base}&projects=abc`);
    expect(bad.status()).toBe(400);
  });

  test('week boundaries follow the local timezone (API)', async ({ request }) => {
    // 13 Dec 12:00Z is Sunday in UTC but already Monday 14 Dec 01:00 in Auckland (UTC+13).
    await addEntry(request, { client: 'Edge Co', project: 'Tz', task: 'Boundary', rate: 60, startAt: '2026-12-13T12:00:00.000Z', endAt: '2026-12-13T13:00:00.000Z' });
    const utc = await (await request.get('/api/reports?period=week&date=2026-12-10&tz=UTC')).json();
    expect(utc.clients.map((c: any) => c.name)).toContain('Edge Co');
    const nz = await (await request.get('/api/reports?period=week&date=2026-12-10&tz=Pacific/Auckland')).json();
    expect(nz.clients.map((c: any) => c.name)).not.toContain('Edge Co');
    const nzNext = await (await request.get('/api/reports?period=week&date=2026-12-14&tz=Pacific/Auckland')).json();
    expect(nzNext.start).toBe('2026-12-14');
    expect(nzNext.clients.map((c: any) => c.name)).toContain('Edge Co');
  });

  test.describe('in Auckland time', () => {
    test.use({ timezoneId: 'Pacific/Auckland' });
    test('browser sends its zone and navigates weeks', async ({ page, request }) => {
      await addEntry(request, { client: 'Edge Co', project: 'Tz', task: 'Boundary', rate: 60, startAt: '2026-12-13T12:00:00.000Z', endAt: '2026-12-13T13:00:00.000Z' });
      await page.goto('/#/report');
      // "now" = 11 Dec 12:00Z = 12 Dec 01:00 NZ: same week 7-13 Dec; the 13 Dec 12:00Z entry is in NEXT week locally.
      await expect(page.locator('.period-label')).toHaveText('Mon 7 Dec to Sun 13 Dec 2026');
      await expect(page.getByRole('article', { name: 'Client Edge Co' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Next period' }).click();
      await expect(page.locator('.period-label')).toHaveText('Mon 14 Dec to Sun 20 Dec 2026');
      await expect(page.getByRole('article', { name: 'Client Edge Co' })).toBeVisible();
    });
  });
});
