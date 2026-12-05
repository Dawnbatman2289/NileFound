/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary, SectionErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { loadModuleWithRetry, isChunkLoadError, type LazyRetryEnvironment } from '../src/utils/lazyWithRetry.ts';

class MockTextNode {
  nodeType = 3;
  nodeValue: string;
  parentNode: MockElement | null = null;
  constructor(text: string) {
    this.nodeValue = text;
  }
  get textContent(): string {
    return this.nodeValue;
  }
  set textContent(v: string) {
    this.nodeValue = v;
  }
}

class MockElement {
  nodeType = 1;
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  ownerDocument: MockDocument;
  parentNode: MockElement | null = null;
  childNodes: Array<MockElement | MockTextNode> = [];
  attributes = new Map<string, string>();
  style: Record<string, string> = {};

  constructor(tagName: string, doc: MockDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = doc;
  }

  get nodeName(): string {
    return this.tagName;
  }
  get firstChild(): MockElement | MockTextNode | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): MockElement | MockTextNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join(' ');
  }
  set textContent(val: string) {
    this.childNodes = val ? [new MockTextNode(val)] : [];
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  appendChild<T extends MockElement | MockTextNode>(child: T): T {
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore<T extends MockElement | MockTextNode>(
    newNode: T,
    refNode: MockElement | MockTextNode | null
  ): T {
    newNode.parentNode = this;
    const idx = refNode ? this.childNodes.indexOf(refNode) : -1;
    if (idx >= 0) this.childNodes.splice(idx, 0, newNode);
    else this.childNodes.push(newNode);
    return newNode;
  }
  removeChild<T extends MockElement | MockTextNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

class MockDocument {
  nodeType = 9;
  defaultView: unknown;
  activeElement: MockElement | null = null;
  body: MockElement;
  documentElement: MockElement;

  constructor() {
    this.documentElement = new MockElement('html', this);
    this.body = new MockElement('body', this);
    this.documentElement.appendChild(this.body);
  }
  createElement(tag: string): MockElement {
    return new MockElement(tag, this);
  }
  createElementNS(_ns: string, tag: string): MockElement {
    return new MockElement(tag, this);
  }
  createTextNode(text: string): MockTextNode {
    return new MockTextNode(text);
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

test('ErrorBoundary renders fallback UI on unhandledrejection window events', async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevHTMLIFrameElement = g.HTMLIFrameElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  const doc = new MockDocument();
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const mockWin = {
    document: doc,
    HTMLIFrameElement: class {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener(type: string, cb: (e: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type: string, cb: (e: unknown) => void) {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent(event: { type: string; [key: string]: unknown }) {
      for (const cb of listeners.get(event.type) ?? []) {
        cb(event);
      }
    },
  };
  doc.defaultView = mockWin;
  g.window = mockWin;
  g.document = doc;
  g.Node = MockElement;
  g.HTMLElement = MockElement;
  g.HTMLIFrameElement = mockWin.HTMLIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const origConsoleError = console.error;
  console.error = () => {};

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

  try {
    await React.act(async () => {
      root.render(React.createElement(ErrorBoundary, null, React.createElement('p', null, 'Healthy screen')));
    });
    assert.ok(container.textContent.includes('Healthy screen'));

    let prevented = false;
    await React.act(async () => {
      mockWin.dispatchEvent({
        type: 'unhandledrejection',
        reason: new Error('Background Firestore listener failed'),
        preventDefault() {
          prevented = true;
        },
      });
    });

    assert.equal(prevented, true);
    assert.ok(container.textContent.includes('Something went wrong'));
    assert.ok(container.textContent.includes('Reload page'));
  } finally {
    await React.act(async () => {
      root.unmount();
    });
    console.error = origConsoleError;
    g.window = prevWindow;
    g.document = prevDocument;
    g.Node = prevNode;
    g.HTMLElement = prevHTMLElement;
    g.HTMLIFrameElement = prevHTMLIFrameElement;
    g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  }
});

test('loadModuleWithRetry retries transient dynamic import errors before reloading', async () => {
  const Dummy: React.FC = () => React.createElement('span', null, 'Loaded');
  let attempts = 0;
  let reloadCount = 0;
  const env: LazyRetryEnvironment = {
    reload: () => {
      reloadCount += 1;
    },
    getLastReloadAt: () => null,
    setLastReloadAt: () => {},
    now: () => 50_000,
    wait: async () => {},
  };

  const result = await loadModuleWithRetry(
    async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new TypeError('Failed to fetch dynamically imported module: /src/components/AdminPanel.tsx');
      }
      return { AdminPanel: Dummy };
    },
    (m) => m.AdminPanel,
    env
  );

  assert.equal(attempts, 2);
  assert.equal(reloadCount, 0);
  assert.equal(result.default, Dummy);
});

test('loadModuleWithRetry triggers one guarded reload and prevents reload loops within cooldown', async () => {
  let storedTs: number | null = null;
  let reloadCount = 0;
  const env: LazyRetryEnvironment = {
    reload: () => {
      reloadCount += 1;
    },
    getLastReloadAt: () => storedTs,
    setLastReloadAt: (ts) => {
      storedTs = ts;
    },
    now: () => 100_000,
    wait: async () => {},
  };

  const failingLoader = async (): Promise<{ AdminPanel: React.FC }> => {
    throw new TypeError('Failed to fetch dynamically imported module: /src/components/AdminPanel.tsx');
  };

  const raceWinner = await Promise.race([
    loadModuleWithRetry(failingLoader, (m) => m.AdminPanel, env).then(() => 'resolved'),
    new Promise<string>((resolve) => setTimeout(() => resolve('pending_reload'), 20)),
  ]);

  assert.equal(raceWinner, 'pending_reload');
  assert.equal(reloadCount, 1);
  assert.equal(storedTs, 100_000);

  // Within the 15s cooldown, it must NOT reload again and must surface the error to SectionErrorBoundary.
  await assert.rejects(
    loadModuleWithRetry(failingLoader, (m) => m.AdminPanel, env),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(reloadCount, 1);
  assert.equal(isChunkLoadError('Failed to fetch dynamically imported module: x'), true);
  assert.equal(isChunkLoadError(new Error('Validation error')), false);
});

test('SectionErrorBoundary isolates lazy screen failure and resets when resetKey changes', async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevHTMLIFrameElement = g.HTMLIFrameElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  const doc = new MockDocument();
  const mockWin = {
    document: doc,
    HTMLIFrameElement: class {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener() {},
    removeEventListener() {},
  };
  doc.defaultView = mockWin;
  g.window = mockWin;
  g.document = doc;
  g.Node = MockElement;
  g.HTMLElement = MockElement;
  g.HTMLIFrameElement = mockWin.HTMLIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const origConsoleError = console.error;
  console.error = () => {};

  const BrokenScreen: React.FC = () => {
    throw new TypeError('Failed to fetch dynamically imported module: /src/components/AdminPanel.tsx');
  };

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const root = createRoot(container as unknown as Element);

  try {
    await React.act(async () => {
      root.render(
        React.createElement(
          'div',
          null,
          React.createElement('span', null, 'Navbar stays intact'),
          React.createElement(
            SectionErrorBoundary,
            { resetKey: 'admin', sectionLabel: 'Operations Desk', resetLabel: 'Back to Campus Feed' },
            React.createElement(BrokenScreen)
          )
        )
      );
    });
    assert.ok(container.textContent.includes('Navbar stays intact'));
    assert.ok(container.textContent.includes('Could not load Operations Desk'));
    assert.ok(container.textContent.includes('Back to Campus Feed'));

    await React.act(async () => {
      root.render(
        React.createElement(
          'div',
          null,
          React.createElement('span', null, 'Navbar stays intact'),
          React.createElement(
            SectionErrorBoundary,
            { resetKey: 'feed', sectionLabel: 'Operations Desk', resetLabel: 'Back to Campus Feed' },
            React.createElement('p', null, 'Feed healthy')
          )
        )
      );
    });
    assert.ok(container.textContent.includes('Feed healthy'));
  } finally {
    await React.act(async () => {
      root.unmount();
    });
    console.error = origConsoleError;
    g.window = prevWindow;
    g.document = prevDocument;
    g.Node = prevNode;
    g.HTMLElement = prevHTMLElement;
    g.HTMLIFrameElement = prevHTMLIFrameElement;
    g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  }
});
