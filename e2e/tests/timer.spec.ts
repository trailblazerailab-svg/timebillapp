import { expect, test } from '@playwright/test';
import { fillNames, reset } from './helpers';

test.beforeEach(async ({ request }) => reset(request));

const clock = (page: import('@playwright/test').Page) => page.locator('.ring-clock');

test.describe('timer', () => {
  test('start, tick, pause, resume, stop and save', async ({ page }) => {
    await page.goto('/#/timer');
    await expect(clock(page)).toHaveText('60:00');
    await fillNames(page, 'Timer Co', 'Clock', 'Tick', '80');
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await expect(page.getByText('Stop time is recorded on pause.')).toBeVisible();

    // The clock counts down.
    await expect(clock(page)).not.toHaveText('60:00');
    const t1 = await clock(page).textContent();
    await expect.poll(async () => clock(page).textContent(), { timeout: 5000 }).not.toBe(t1);

    // Pause freezes it.
    await page.getByRole('button', { name: 'Pause timer' }).click();
    await expect(page.getByRole('button', { name: 'Resume timer' })).toBeVisible();
    await expect(page.locator('.ring-phase')).toContainText('(paused)');
    const frozen = await clock(page).textContent();
    await page.waitForTimeout(2200);
    expect(await clock(page).textContent()).toBe(frozen);

    // Resume continues from there.
    await page.getByRole('button', { name: 'Resume timer' }).click();
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await expect.poll(async () => clock(page).textContent(), { timeout: 5000 }).not.toBe(frozen);

    await page.getByRole('button', { name: 'Stop and save' }).click();
    await expect(page.getByText(/Saved \d+(h|m).* to Timer Co \/ Clock \/ Tick\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();

    await page.getByRole('link', { name: 'Entries' }).click();
    const row = page.locator('.entry', { hasText: 'Timer Co / Clock' });
    await expect(row).toContainText('Tick');
    await expect(row.locator('.entry-side span').first()).toHaveText(/^\d+(h|m)/);
    // The new names reached the dropdowns.
    await page.getByRole('link', { name: 'Timer' }).click();
    await page.getByRole('button', { name: 'Show client list' }).click();
    await expect(page.getByRole('option', { name: 'Timer Co' })).toBeVisible();
  });

  test('open-ended stopwatch counts up', async ({ page }) => {
    await page.goto('/#/timer');
    await fillNames(page, 'Timer Co', 'Clock', 'Up', '10');
    // Total time down to "No limit"
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Total time minus 15' }).click();
    await expect(page.getByText('No limit').first()).toBeVisible();
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.locator('.ring-phase')).toHaveText('Elapsed');
    await expect.poll(async () => clock(page).textContent(), { timeout: 5000 }).toMatch(/^00:0[1-9]$/);
  });

  test('Pomodoro preview', async ({ page }) => {
    await page.goto('/#/timer');
    await page.getByRole('switch', { name: 'Pomodoro' }).click();
    await expect(page.getByRole('img', { name: '2 work blocks, 50 minutes of work and 10 minutes of breaks' })).toBeVisible();
    await expect(page.getByText('2 work blocks (50 min) and 10 min of breaks')).toBeVisible();
    await expect(clock(page)).toHaveText('25:00');
    await expect(page.locator('.ring-phase')).toHaveText('Work 1');
    await page.getByRole('button', { name: 'Work minus 5' }).click(); // 20
    await page.getByRole('button', { name: 'Break plus 5' }).click(); // 10
    await expect(page.getByText('2 work blocks (40 min) and 20 min of breaks')).toBeVisible();
    await expect(clock(page)).toHaveText('20:00');
  });

  test('Pomodoro validation: total shorter than one work period', async ({ page }) => {
    await page.goto('/#/timer');
    await fillNames(page, 'Timer Co', 'Clock', 'Pomo', '10');
    await page.getByRole('switch', { name: 'Pomodoro' }).click();
    await page.getByRole('button', { name: 'Work plus 5' }).click(); // 30
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Total time minus 15' }).click(); // 15
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.getByText('Total time must be at least one work period.')).toBeVisible();
  });

  test('timer validation shows field errors', async ({ page }) => {
    await page.goto('/#/timer');
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.getByText('Enter a client.')).toBeVisible();
    await expect(page.getByText('Enter a task.')).toBeVisible();
  });

  test('page reload restores a running timer, and a paused one', async ({ page }) => {
    await page.goto('/#/timer');
    await fillNames(page, 'Timer Co', 'Clock', 'Reload', '10');
    await page.getByRole('button', { name: 'Start timer' }).click();
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await page.waitForTimeout(2500);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await expect(page.getByText('Timer Co / Clock')).toBeVisible();
    const after = await clock(page).textContent();
    expect(after).toMatch(/^59:5\d$|^59:[0-4]\d$/); // continued, not reset to 60:00
    expect(after).not.toBe('60:00');

    await page.getByRole('button', { name: 'Pause timer' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Resume timer' })).toBeVisible();
    await expect(page.getByText(/Paused at/)).toBeVisible();
    await page.getByRole('button', { name: 'Resume timer' }).click();
    await page.getByRole('button', { name: 'Stop and save' }).click();
    await expect(page.getByText(/^Saved /)).toBeVisible();
  });

  test('discard throws the timer away without saving', async ({ page, request }) => {
    await page.goto('/#/timer');
    await fillNames(page, 'Timer Co', 'Clock', 'Gone', '10');
    await page.getByRole('button', { name: 'Start timer' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await page.getByRole('button', { name: 'Discard timer' }).click();
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();
    const { entries } = await (await request.get('/api/entries')).json();
    expect(entries).toHaveLength(0);
  });

  test('client Pomodoro phases mirror the server (work, then break)', async ({ page, request }) => {
    test.setTimeout(120_000);
    // 3 min total, 1 min work, 1 min break: work1 0-60s, break 60-120s, work2 120-180s.
    const r = await request.post('/api/timer/start', {
      data: { client: 'Timer Co', project: 'Clock', task: 'Phase', billable: true, hourlyRate: 10, intendedMin: 3, pomodoro: { totalMin: 3, workMin: 1, breakMin: 1 } },
    });
    expect(r.ok()).toBeTruthy();
    await page.goto('/#/timer');
    await expect(page.locator('.ring-phase')).toHaveText('Work 1');
    await expect(clock(page)).toHaveText(/^0[01]:\d\d$/);
    const s1 = (await (await request.get('/api/timer')).json()).timer;
    expect(s1.phase).toBe('work');
    expect(s1.phaseIndex).toBe(1);

    await expect(page.locator('.ring-phase')).toHaveText('Break', { timeout: 70_000 });
    const s2 = (await (await request.get('/api/timer')).json()).timer;
    expect(s2.phase).toBe('break');
    // Client countdown agrees with the server's phase remaining within 2 s.
    const text = (await clock(page).textContent())!;
    const [mm, ss] = text.split(':').map(Number);
    expect(Math.abs(mm! * 60 + ss! - s2.phaseRemainingSeconds)).toBeLessThanOrEqual(2);
  });
});
