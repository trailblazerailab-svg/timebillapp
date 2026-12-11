import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './build-app.js';
import { openDb } from './db.js';

// Local/self-hosted entry. On Vercel the API runs from /api/index.ts instead.
const here = path.dirname(fileURLToPath(import.meta.url));
const app = buildApp({ db: openDb(), staticDir: path.resolve(here, '../../web/dist') });
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';

app
  .listen({ port, host })
  .then(() => console.log(`TimeBill server listening on http://${host}:${port}`))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
