import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadCsvWithBom, sanitizeCsvCell } from './csv.ts';

test('sanitizeCsvCell neutralizes leading formulas, whitespace formulas, and embedded newline formulas', () => {
  assert.equal(sanitizeCsvCell('=1+1'), '"\'=1+1"');
  assert.equal(sanitizeCsvCell('+1+1'), '"\'+1+1"');
  assert.equal(sanitizeCsvCell('-1+1'), '"\'-1+1"');
  assert.equal(sanitizeCsvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(sanitizeCsvCell('  =CMD()'), '"\'  =CMD()"');
  assert.equal(sanitizeCsvCell('row1\r\n=SUM(1)'), '"\'row1\r\n=SUM(1)"');
  assert.equal(sanitizeCsvCell('Normal "quoted" text'), '"Normal ""quoted"" text"');
});

test('downloadCsvWithBom prepends UTF-8 BOM, appends anchor to DOM, and defers URL revocation', async () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;

  const events: string[] = [];
  let capturedBlob: Blob | null = null;
  let capturedDelay = -1;
  let revokeCallback: (() => void) | null = null;

  const fakeLink = {
    href: '',
    download: '',
    click: () => events.push('click'),
  };

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => fakeLink,
      body: {
        appendChild: (node: unknown) => {
          if (node === fakeLink) events.push('append');
        },
        removeChild: (node: unknown) => {
          if (node === fakeLink) events.push('remove');
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setTimeout: (fn: () => void, ms: number) => {
        capturedDelay = ms;
        revokeCallback = fn;
        return 1;
      },
    },
  });
  URL.createObjectURL = (obj: Blob | MediaSource) => {
    capturedBlob = obj as Blob;
    events.push('createObjectURL');
    return 'blob:nilefound-test';
  };
  URL.revokeObjectURL = (url: string) => {
    events.push(`revoke:${url}`);
  };

  try {
    downloadCsvWithBom('test.csv', 'A,B\n1,2');
    assert.deepEqual(events, ['createObjectURL', 'append', 'click', 'remove']);
    assert.equal(fakeLink.download, 'test.csv');
    assert.equal(fakeLink.href, 'blob:nilefound-test');
    assert.equal(capturedDelay, 1000);
    assert.ok(capturedBlob);
    const bytes = new Uint8Array(await (capturedBlob as Blob).arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.ok(revokeCallback);
    (revokeCallback as () => void)();
    assert.equal(events.at(-1), 'revoke:blob:nilefound-test');
  } finally {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDocument });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
  }
});
