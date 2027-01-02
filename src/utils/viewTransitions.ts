/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Progressive-enhancement wrapper around document.startViewTransition().
 * Falls back cleanly in unsupported browsers, SSR/Node, and when the user
 * prefers reduced motion.
 */

import { flushSync } from 'react-dom';

type ViewTransitionLike = {
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

export interface ViewTransitionOptions {
  skip?: boolean;
  focusTarget?: () => HTMLElement | null;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function runWithViewTransition(
  update: () => void,
  options: ViewTransitionOptions = {}
): void {
  const focusAfter = () => {
    const el = options.focusTarget?.();
    el?.focus?.();
  };

  if (options.skip || typeof document === 'undefined' || prefersReducedMotion()) {
    update();
    if (options.focusTarget) {
      focusAfter();
    }
    return;
  }

  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition !== 'function') {
    update();
    if (options.focusTarget) {
      focusAfter();
    }
    return;
  }

  try {
    const transition = doc.startViewTransition(() => {
      flushSync(update);
    });
    if (options.focusTarget) {
      void transition.finished.finally(focusAfter);
    }
  } catch {
    update();
    if (options.focusTarget) {
      focusAfter();
    }
  }
}
