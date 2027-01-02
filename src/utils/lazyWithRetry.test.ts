import test from 'node:test';
import assert from 'node:assert/strict';
import { importWithRetry, isChunkFetchError } from './lazyWithRetry.ts';

test('isChunkFetchError identifies Vite and browser dynamic import failures', () => {
  assert.equal(
    isChunkFetchError(new TypeError('Failed to fetch dynamically imported module: https://example.com/a.tsx')),
    true
  );
  assert.equal(isChunkFetchError(new Error('Importing a module script failed.')), true);
  assert.equal(isChunkFetchError(new Error('Loading chunk 42 failed')), true);
  assert.equal(isChunkFetchError(new Error('Unexpected syntax error')), false);
});

test('importWithRetry retries transient chunk fetch errors and succeeds when network recovers', async () => {
  let calls = 0;
  const delaysObserved: number[] = [];
  const result = await importWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        throw new TypeError('Failed to fetch dynamically imported module: /src/components/GuideAndWhatsNewModal.tsx');
      }
      return { ok: true };
    },
    {
      delaysMs: [10, 20],
      sleep: async (ms) => {
        delaysObserved.push(ms);
      },
    }
  );

  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 3);
  assert.deepEqual(delaysObserved, [10, 20]);
});

test('importWithRetry does not retry non-chunk errors and rethrows after exhausting retries', async () => {
  let nonChunkCalls = 0;
  await assert.rejects(
    () =>
      importWithRetry(
        async () => {
          nonChunkCalls += 1;
          throw new Error('Component init bug');
        },
        { delaysMs: [10, 20], sleep: async () => {} }
      ),
    /Component init bug/
  );
  assert.equal(nonChunkCalls, 1);

  let exhaustedCalls = 0;
  await assert.rejects(
    () =>
      importWithRetry(
        async () => {
          exhaustedCalls += 1;
          throw new TypeError('Failed to fetch dynamically imported module: /chunk.js');
        },
        { delaysMs: [5], sleep: async () => {} }
      ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(exhaustedCalls, 2);
});
