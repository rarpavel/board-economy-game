/** TEMPORARY (#341). */
import { cpus } from 'node:os';
import { test } from '@playwright/test';
import { machineSlowness } from './machine.ts';

test('probe', async ({ browser }) => {
  console.log('ZZ cpu', cpus()[0]?.model);
  for (let i = 0; i < 4; i += 1)
    for (const dpr of [1, 2] as const) await machineSlowness(browser, dpr);
});
