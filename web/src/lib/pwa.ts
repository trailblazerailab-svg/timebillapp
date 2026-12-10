export interface PwaEnv {
  isProd: boolean;
  serviceWorker?: Pick<ServiceWorkerContainer, 'register'>;
}

/** Registers /sw.js in production builds only. Resolves to true when a registration was requested. */
export async function registerServiceWorker(env: PwaEnv): Promise<boolean> {
  if (!env.isProd || !env.serviceWorker) return false;
  try {
    await env.serviceWorker.register('/sw.js', { scope: '/' });
    return true;
  } catch {
    return false; // the app works without it
  }
}

export function startPwa(): void {
  const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
  const go = () => { void registerServiceWorker({ isProd: import.meta.env.PROD, serviceWorker: sw }); };
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
