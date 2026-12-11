// Explicit Vercel entry (services config). The app itself lives in index.ts, which
// skips listen() when VERCEL is set and exports the Fastify instance.
import app from './index.js';

export default app;
