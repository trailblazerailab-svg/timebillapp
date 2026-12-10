import { expect, test, type APIRequestContext } from '@playwright/test';
import { clientCard, expectTotals, freezeDate, reset, SEED_TOTALS, stat } from './helpers';

test.beforeEach(async ({ page, request }) => {
  await reset(request, true);
  await freezeDate(page);
});

async function clientId(request: APIRequestContext, name: string) {
  const { clients } = await (await request.get('/api/lookups')).json();
  return clients.find((c: any) => c.name === name).id as number;
}

test.describe('invoicing', () => {
  test('preview, create, entries flip to billed, report amounts change', async ({ page }) => {
    await page.goto('/#/report');
    await expectTotals(page, SEED_TOTALS);
    const gen = () => clientCard(page, 'Alder and Finch').getByRole('button', { name: 'Generate invoice for Alder and Finch' });
    await gen().click();

    const dlg = page.getByRole('dialog', { name: 'Invoice preview for Alder and Finch' });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('tbody tr')).toHaveCount(3);
    await expect(dlg).toContainText('Brand Refresh / Logo concepts');
    await expect(dlg.locator('tfoot')).toContainText('$456.25');
    await expect(dlg.locator('tbody tr').first()).toContainText('2h 5m'); // Pomodoro: breaks excluded

    // Cancel does nothing.
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expectTotals(page, SEED_TOTALS);

    await gen().click();
    await page.getByRole('button', { name: 'Create invoice' }).click();
    await expect(page.getByText('Invoice INV-0003 created.')).toBeVisible();
    await expect(clientCard(page, 'Alder and Finch')).toContainText('All billed');
    await expect(clientCard(page, 'Alder and Finch').getByRole('button')).toHaveCount(0);
    await expectTotals(page, { hours: '27h 20m', revenue: '$2,156.25', billed: '$1,931.25', unbilled: '$225.00' });

    await page.getByRole('link', { name: 'View invoice' }).click();
    await expect(page.getByRole('heading', { name: 'Invoice INV-0003' })).toBeVisible();
    await expect(page.locator('.invoice-sheet tfoot')).toContainText('$456.25');
  });

  test('second attempt has nothing to invoice (UI hides the button, API returns 409)', async ({ page, request }) => {
    const id = await clientId(request, 'Alder and Finch');
    const body = { clientId: id, period: 'week', date: '2026-12-11', tz: 'UTC' };
    const first = await request.post('/api/invoices', { data: body });
    expect(first.status()).toBe(201);
    const second = await request.post('/api/invoices', { data: body });
    expect(second.status()).toBe(409);
    expect((await second.json()).error.code).toBe('NOTHING_TO_INVOICE');
    const preview = await request.post('/api/invoices/preview', { data: body });
    expect((await preview.json()).lines).toHaveLength(0);
    await page.goto('/#/report');
    await expect(page.getByRole('button', { name: 'Generate invoice for Alder and Finch' })).toHaveCount(0);
  });

  test('double click on Create invoice makes exactly one invoice', async ({ page, request }) => {
    await page.goto('/#/report');
    await page.getByRole('button', { name: 'Generate invoice for Northwind Studio' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.locator('tbody tr')).toHaveCount(1); // only the Fri 11 Dec development entry is unbilled
    await expect(dlg.locator('tfoot')).toContainText('$225.00');
    await dlg.getByRole('button', { name: 'Create invoice' }).dblclick();
    await expect(page.getByText(/Invoice INV-\d+ created\./)).toBeVisible();
    const { invoices } = await (await request.get('/api/invoices')).json();
    expect(invoices).toHaveLength(3); // 2 seeded + 1
  });

  test('editing a task rate afterwards leaves the invoice and billed amount unchanged', async ({ page, request }) => {
    await page.goto('/#/report');
    await page.getByRole('button', { name: 'Generate invoice for Alder and Finch' }).click();
    await page.getByRole('button', { name: 'Create invoice' }).click();
    await expect(page.getByText('Invoice INV-0003 created.')).toBeVisible();
    await expectTotals(page, { hours: '27h 20m', revenue: '$2,156.25', billed: '$1,931.25', unbilled: '$225.00' });

    const { clients } = await (await request.get('/api/lookups')).json();
    const logo = clients.find((c: any) => c.name === 'Alder and Finch').projects[0].tasks[0];
    const dev = clients.find((c: any) => c.name === 'Northwind Studio').projects[0].tasks.find((t: any) => t.name === 'Development');
    expect((await request.patch(`/api/tasks/${logo.id}`, { data: { hourlyRate: 200 } })).ok()).toBeTruthy();
    expect((await request.patch(`/api/tasks/${dev.id}`, { data: { hourlyRate: 100 } })).ok()).toBeTruthy();

    await page.reload();
    // Billed amounts stay on the snapshot; the unbilled Northwind dev entry follows the new rate (2.5h x 100).
    await expectTotals(page, { hours: '27h 20m', revenue: '$2,181.25', billed: '$1,931.25', unbilled: '$250.00' });
    const inv = await (await request.get('/api/invoices/3')).json();
    expect(inv.total).toBe(456.25);
    expect(inv.lines.every((l: any) => l.rate === 75)).toBe(true);
    await page.goto('/#/invoices/3');
    await expect(page.locator('.invoice-sheet tfoot')).toContainText('$456.25');
    await expect(page.locator('.invoice-sheet tbody tr').first()).toContainText('$75.00');
  });

  test('billed entries cannot be edited or deleted', async ({ page, request }) => {
    await page.goto('/#/entries');
    const billedRow = page.locator('.entry', { hasText: 'Contract Portal' }).first();
    await expect(billedRow).toContainText('Billed');
    await expect(billedRow.getByRole('button')).toHaveCount(0);
    await expect(page.locator('.entry', { hasText: 'Billed' }).getByRole('button')).toHaveCount(0);
    const open = page.locator('.entry:not(:has(.badge))').first();
    await expect(open.getByRole('button', { name: /^Edit/ })).toBeVisible();
    await expect(open.getByRole('button', { name: /^Delete/ })).toBeVisible();

    const { entries } = await (await request.get('/api/entries')).json();
    const billed = entries.find((e: any) => e.status === 'billed');
    const patch = await request.patch(`/api/entries/${billed.id}`, { data: { task: 'Hacked' } });
    expect(patch.status()).toBe(409);
    expect((await patch.json()).error.code).toBe('ALREADY_BILLED');
    const del = await request.delete(`/api/entries/${billed.id}`);
    expect(del.status()).toBe(409);
  });

  test('unbilled entry can be edited and deleted from the Entries screen', async ({ page, request }) => {
    await page.goto('/#/entries');
    await page.getByRole('button', { name: 'Delete Logo concepts entry' }).first().click();
    await page.getByRole('button', { name: 'Delete entry' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const { entries } = await (await request.get('/api/entries')).json();
    expect(entries).toHaveLength(10);
    await page.getByRole('button', { name: 'Edit Logo concepts entry' }).first().click();
    await page.getByLabel('End').fill('18:00');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goto('/#/report');
    await expect(stat(page, 'Hours')).not.toHaveText('27h 20m');
  });
});
