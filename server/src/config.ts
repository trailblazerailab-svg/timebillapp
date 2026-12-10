import type { Config } from '@timebill/shared';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    currency: env.TIMEBILL_CURRENCY || 'USD',
    currencySymbol: env.TIMEBILL_CURRENCY_SYMBOL || '$',
    weekStart: 'monday',
  };
}
