// Vercel's Fastify detection loads src/app.* as the function entry and wants a module whose
// only export is the default app. The app is built in build-app.ts and started in index.ts.
import app from './index.js';

export default app;
