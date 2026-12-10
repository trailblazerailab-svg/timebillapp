import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './pwa';

describe('registerServiceWorker', () => {
  it('registers /sw.js at the root scope in production', async () => {
    const register = vi.fn().mockResolvedValue({});
    expect(await registerServiceWorker({ isProd: true, serviceWorker: { register } })).toBe(true);
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });
  it('does nothing in development', async () => {
    const register = vi.fn();
    expect(await registerServiceWorker({ isProd: false, serviceWorker: { register } })).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });
  it('does nothing without service worker support', async () => {
    expect(await registerServiceWorker({ isProd: true })).toBe(false);
  });
  it('swallows a failed registration', async () => {
    const register = vi.fn().mockRejectedValue(new Error('denied'));
    expect(await registerServiceWorker({ isProd: true, serviceWorker: { register } })).toBe(false);
  });
});
