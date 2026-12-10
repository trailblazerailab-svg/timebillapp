import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards the rules in public/sw.js that matter most: the API is never handled, so never cached.
describe('public/sw.js and manifest', () => {
  const sw = readFileSync(resolve(__dirname, '../../public/sw.js'), 'utf8');
  it('leaves /api requests to the network', () => {
    expect(sw).toMatch(/pathname\.startsWith\('\/api\/'\)[^\n]*return;/);
  });
  it('has an offline fallback message', () => {
    expect(sw).toContain('TimeBill is offline');
  });
  it('manifest has the required fields and glacier colours', () => {
    const m = JSON.parse(readFileSync(resolve(__dirname, '../../public/manifest.webmanifest'), 'utf8'));
    expect(m).toMatchObject({ name: 'TimeBill', short_name: 'TimeBill', display: 'standalone', theme_color: '#1F5F82', background_color: '#EAF3F8' });
    expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}/${i.purpose}`)).toEqual(['192x192/any', '512x512/any', '512x512/maskable']);
  });
});
