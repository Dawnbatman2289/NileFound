/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Resilient React.lazy wrapper that retries transient dynamic import failures
 * and performs a single guarded page reload on stale dev/prod chunks.
 */

import React, { lazy } from 'react';

const CHUNK_RELOAD_KEY = 'nilefound_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Loading chunk') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  );
}

export interface LazyRetryEnvironment {
  reload: () => void;
  getLastReloadAt: () => number | null;
  setLastReloadAt: (ts: number) => void;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

function getDefaultEnv(): LazyRetryEnvironment | null {
  if (typeof window === 'undefined') return null;
  return {
    reload: () => window.location.reload(),
    getLastReloadAt: () => {
      try {
        const raw = window.sessionStorage?.getItem(CHUNK_RELOAD_KEY);
        if (!raw) return null;
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    setLastReloadAt: (ts: number) => {
      try {
        window.sessionStorage?.setItem(CHUNK_RELOAD_KEY, String(ts));
      } catch {
        // Ignore storage errors in restricted browser contexts.
      }
    },
    now: () => Date.now(),
    wait: (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms)),
  };
}

export async function loadModuleWithRetry<TModule, TProps>(
  loader: () => Promise<TModule>,
  selectExport: (mod: TModule) => React.ComponentType<TProps>,
  envOverride?: LazyRetryEnvironment | null
): Promise<{ default: React.ComponentType<TProps> }> {
  const env = envOverride !== undefined ? envOverride : getDefaultEnv();
  try {
    const mod = await loader();
    return { default: selectExport(mod) };
  } catch (firstError: unknown) {
    if (!isChunkLoadError(firstError)) {
      throw firstError;
    }

    if (env) {
      await env.wait(250);
      try {
        const retriedMod = await loader();
        return { default: selectExport(retriedMod) };
      } catch (retryError: unknown) {
        if (!isChunkLoadError(retryError)) {
          throw retryError;
        }
        const now = env.now();
        const lastReloadAt = env.getLastReloadAt();
        if (lastReloadAt === null || now - lastReloadAt > RELOAD_COOLDOWN_MS) {
          env.setLastReloadAt(now);
          env.reload();
          return new Promise<never>(() => {});
        }
        throw retryError;
      }
    }

    throw firstError;
  }
}

export function lazyWithRetry<TModule, TProps>(
  loader: () => Promise<TModule>,
  selectExport: (mod: TModule) => React.ComponentType<TProps>
): React.LazyExoticComponent<React.ComponentType<TProps>> {
  return lazy(() => loadModuleWithRetry(loader, selectExport));
}
