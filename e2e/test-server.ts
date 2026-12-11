/**
 * E2E launcher: the real TimeBill app (buildApp + built web/dist) on a temp
 * database, plus a test-only POST /__e2e/reset?seed=1 that wipes the data
 * (and optionally loads the sample seed) so every test starts from a known state.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../server/src/build-app';
import { openDb } from '../server/src/db';
import { seed } from '../server/src/seed';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = openDb();
const app = buildApp({ db, staticDir: path.resolve(here, '../web/dist') });

app.post('/__e2e/reset', async (req) => {
  db.exec(
    'DELETE FROM timer_pause; DELETE FROM active_timer; DELETE FROM invoice_line; DELETE FROM break_segment; ' +
      'DELETE FROM time_entry; DELETE FROM invoice; DELETE FROM task; DELETE FROM project; DELETE FROM client;',
  );
  if ((req.query as { seed?: string }).seed === '1') seed(db);
  return { ok: true };
});

const port = Number(process.env.PORT || 3123);
await app.listen({ port, host: '127.0.0.1' });
console.log(`e2e server on ${port}`);
