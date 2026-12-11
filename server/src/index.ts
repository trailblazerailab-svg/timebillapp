import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './build-app.js';
import { openDb } from './db.js';

// import.meta.url is empty when the file is bundled as CommonJS (Vercel), so fall back to cwd.
const here = import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
const onVercel = Boolean(process.env.VERCEL);
const db = openDb();
// On Vercel the web app is served by its own service, so no static files here.
const app = buildApp({ db, staticDir: onVercel ? null : path.resolve(here, '../../web/dist') });

if (!onVercel) {
  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || '127.0.0.1';
  app
    .listen({ port, host })
    .then(() => console.log(`TimeBill server listening on http://${host}:${port}`))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

// Vercel's Fastify support imports this default export instead of calling listen().
export default app;
