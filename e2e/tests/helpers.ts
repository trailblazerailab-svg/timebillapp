import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/** Wipe the e2e database; seed=true loads the sample data (week of 7-13 Dec 2026). */
export async function reset(request: APIRequestContext, seed = false) {
  const r = await request.post(`/__e2e/reset${seed ? '?seed=1' : ''}`);
  expect(r.ok()).toBeTruthy();
}

/** The seeded week is "today" for seeded tests: Friday 11 Dec 2026, 12:00 UTC. */
export const SEED_NOW = new Date('2026-12-11T12:00:00.000Z');
export async function freezeDate(page: Page) {
  await page.clock.setFixedTime(SEED_NOW);
}

export async function addEntry(
  request: APIRequestContext,
  e: { client: string; project: string; task: string; startAt: string; endAt: string; rate?: number | null; billable?: boolean },
) {
  const r = await request.post('/api/entries', {
    data: { client: e.client, project: e.project, task: e.task, billable: e.billable ?? true, hourlyRate: e.rate ?? 100, startAt: e.startAt, endAt: e.endAt },
  });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}

export const combo = (page: Page, name: 'Client' | 'Project' | 'Task') => page.getByRole('combobox', { name, exact: true });
export const listbox = (page: Page, name: 'Client' | 'Project' | 'Task') => page.getByRole('listbox', { name: `${name} suggestions` });

export async function fillNames(page: Page, client: string, project: string, task: string, rate?: string) {
  await combo(page, 'Client').fill(client);
  await combo(page, 'Project').fill(project);
  await combo(page, 'Task').fill(task);
  if (rate !== undefined) await page.getByLabel('Hourly rate for this task').fill(rate);
}

export const stat = (page: Page, label: string): Locator =>
  page.locator('.stat', { has: page.locator('.stat-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.stat-value');

export const clientCard = (page: Page, name: string) => page.getByRole('article', { name: `Client ${name}` });

export async function expectTotals(page: Page, t: { hours: string; revenue: string; billed: string; unbilled: string }) {
  await expect(stat(page, 'Hours')).toHaveText(t.hours);
  await expect(stat(page, 'Revenue')).toHaveText(t.revenue);
  await expect(stat(page, 'Billed')).toHaveText(t.billed);
  await expect(stat(page, 'Unbilled')).toHaveText(t.unbilled);
}

/** Totals of the untouched seed for the week 7-13 Dec 2026 (and for December 2026). */
export const SEED_TOTALS = { hours: '27h 20m', revenue: '$2,156.25', billed: '$1,475.00', unbilled: '$681.25' };
