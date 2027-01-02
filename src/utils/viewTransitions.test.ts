import test from 'node:test';
import assert from 'node:assert/strict';
import { prefersReducedMotion, runWithViewTransition } from './viewTransitions.ts';

test('prefersReducedMotion returns false safely when window is unavailable', () => {
  assert.equal(prefersReducedMotion(), false);
});

test('runWithViewTransition runs update synchronously when document is absent', () => {
  let called = 0;
  let focused = 0;
  const mockEl = {
    focus: () => {
      focused += 1;
    },
  } as unknown as HTMLElement;

  runWithViewTransition(
    () => {
      called += 1;
    },
    { focusTarget: () => mockEl }
  );

  assert.equal(called, 1);
  assert.equal(focused, 1);
});

test('runWithViewTransition skips startViewTransition when skip is true', () => {
  const prevDoc = globalThis.document;
  let vtCalls = 0;
  let updateCalls = 0;

  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        startViewTransition: (cb: () => void) => {
          vtCalls += 1;
          cb();
          return { finished: Promise.resolve() };
        },
      },
    });

    runWithViewTransition(
      () => {
        updateCalls += 1;
      },
      { skip: true }
    );

    assert.equal(vtCalls, 0);
    assert.equal(updateCalls, 1);
  } finally {
    if (prevDoc === undefined) {
      Reflect.deleteProperty(globalThis, 'document');
    } else {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDoc });
    }
  }
});

test('runWithViewTransition bypasses startViewTransition when reduced motion is enabled', () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  let vtCalls = 0;
  let updateCalls = 0;

  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }),
      },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        startViewTransition: (cb: () => void) => {
          vtCalls += 1;
          cb();
          return { finished: Promise.resolve() };
        },
      },
    });

    assert.equal(prefersReducedMotion(), true);
    runWithViewTransition(() => {
      updateCalls += 1;
    });

    assert.equal(vtCalls, 0);
    assert.equal(updateCalls, 1);
  } finally {
    if (prevDoc === undefined) {
      Reflect.deleteProperty(globalThis, 'document');
    } else {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDoc });
    }
    if (prevWin === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWin });
    }
  }
});
