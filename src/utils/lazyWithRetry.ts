/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resilient React.lazy wrapper that retries transient dynamic module fetch errors
 * caused by flaky campus networks or fresh deployments before failing.
 */

import React, { lazy } from 'react';

const RETRY_DELAYS_MS = [350, 900] as const;

export function isChunkFetchError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Loading chunk') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('NetworkError')
  );
}

export async function importWithRetry<T>(
  importer: () => Promise<T>,
  options?: { delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void> }
): Promise<T> {
  const delays = options?.delaysMs ?? RETRY_DELAYS_MS;
  const sleep =
    options?.sleep ?? ((ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms)));

  let attempt = 0;
  for (;;) {
    try {
      return await importer();
    } catch (error: unknown) {
      if (!isChunkFetchError(error) || attempt >= delays.length) {
        throw error;
      }
      await sleep(delays[attempt]);
      attempt += 1;
    }
  }
}

export function lazyWithRetry<TModule, TProps extends object>(
  importer: () => Promise<TModule>,
  pick: (mod: TModule) => React.FC<TProps>
): React.LazyExoticComponent<React.FC<TProps>> {
  return lazy(() => importWithRetry(importer).then((mod) => ({ default: pick(mod) })));
}
