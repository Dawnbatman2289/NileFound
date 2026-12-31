import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFormatInfo,
  computeReedSolomonEcc,
  computeVersionInfo,
  encodeQrMatrix,
  renderQrSvg,
  renderQrSvgDataUri,
} from './qrSvg.ts';

function verifyFinderPattern(modules: Uint8Array[], top: number, left: number): void {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const border = r === 0 || r === 6 || c === 0 || c === 6;
      const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const expected = border || center ? 1 : 0;
      assert.equal(modules[top + r][left + c], expected, `finder mismatch at (${top + r},${left + c})`);
    }
  }
}

// Helper to verify ISO/IEC 18004 format strip parity and extract raw codewords in zig-zag order.
function extractRawBits(modules: Uint8Array[], size: number, version: number): number[] {
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));
  const mark = (r: number, c: number) => {
    if (r >= 0 && r < size && c >= 0 && c < size) reserved[r][c] = 1;
  };
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      mark(dr, dc);
      mark(dr, size - 7 + dc);
      mark(size - 7 + dr, dc);
    }
  }
  for (let i = 8; i < size - 8; i += 1) {
    mark(6, i);
    mark(i, 6);
  }
  const alignByVer: Record<number, number[]> = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  for (const r of alignByVer[version]) {
    for (const c of alignByVer[version]) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) mark(r + dr, c + dc);
      }
    }
  }
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      mark(8, i);
      mark(i, 8);
    }
  }
  for (let r = size - 8; r < size; r += 1) mark(r, 8);
  for (let c = size - 8; c < size; c += 1) mark(8, c);
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      mark(r, c);
      mark(c, r);
    }
  }

  const maskMatches = (m: number, r: number, c: number) => {
    switch (m) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  // Read format info copy 1 to discover maskId
  const coords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt = 0;
  for (const [r, c] of coords) fmt = (fmt << 1) | modules[r][c];
  const unmaskedFmt = fmt ^ 0x5412;
  const maskId = (unmaskedFmt >>> 10) & 0b111;

  const bits: number[] = [];
  let upward = true;
  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = rightCol - dx;
        if (reserved[r][c]) continue;
        let bit = modules[r][c];
        if (maskMatches(maskId, r, c)) bit ^= 1;
        bits.push(bit);
      }
    }
    upward = !upward;
  }
  return bits;
}

test('computeFormatInfo and computeVersionInfo match known ISO/IEC 18004 vectors', () => {
  // Known vector: ECC-M (00), mask 0 (000) -> BCH masked format = 0x5412
  assert.equal(computeFormatInfo('M', 0), 0x5412);
  // Known vector: ECC-L (01), mask 4 (100) -> 0x6280? Check exact ISO table: 0x77c4 is L,0
  assert.equal(computeFormatInfo('L', 0), 0x77c4);
  // Known vector: Version 7 BCH(18,6) = 0x07C94
  assert.equal(computeVersionInfo(7), 0x07c94);
});

test('encodeQrMatrix renders valid finder, timing, dark module, format copies, and decodes round-trip', () => {
  const payload = 'https://nilefound.ai.studio/item/demo-item-1';
  const { version, size, modules, maskId } = encodeQrMatrix(payload, 'M');

  assert.equal(size, 17 + version * 4);
  assert.equal(version, 4); // 44 bytes fits in V4-M (62 bytes max, V3-M is 42 bytes)

  verifyFinderPattern(modules, 0, 0);
  verifyFinderPattern(modules, 0, size - 7);
  verifyFinderPattern(modules, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    assert.equal(modules[6][i], i % 2 === 0 ? 1 : 0);
    assert.equal(modules[i][6], i % 2 === 0 ? 1 : 0);
  }
  // Always-dark module
  assert.equal(modules[size - 8][8], 1);

  // Both format info copies match expected BCH word
  const expectedFmt = computeFormatInfo('M', maskId);
  const copy1Coords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let copy1 = 0;
  for (const [r, c] of copy1Coords) copy1 = (copy1 << 1) | modules[r][c];
  assert.equal(copy1, expectedFmt);

  let copy2 = 0;
  for (let i = 0; i < 7; i += 1) copy2 = (copy2 << 1) | modules[size - 1 - i][8];
  for (let i = 0; i < 8; i += 1) copy2 = (copy2 << 1) | modules[8][size - 8 + i];
  assert.equal(copy2, expectedFmt);

  // De-interleave V4-M (2 blocks x 32 data + 18 ECC) and verify RS ECC + payload round-trip!
  const rawBits = extractRawBits(modules, size, version);
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= rawBits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k += 1) b = (b << 1) | rawBits[i + k];
    codewords.push(b);
  }
  const block0Data = new Uint8Array(32);
  const block1Data = new Uint8Array(32);
  const block0Ecc = new Uint8Array(18);
  const block1Ecc = new Uint8Array(18);
  for (let i = 0; i < 32; i += 1) {
    block0Data[i] = codewords[i * 2];
    block1Data[i] = codewords[i * 2 + 1];
  }
  for (let i = 0; i < 18; i += 1) {
    block0Ecc[i] = codewords[64 + i * 2];
    block1Ecc[i] = codewords[64 + i * 2 + 1];
  }
  assert.deepEqual(computeReedSolomonEcc(block0Data, 18), block0Ecc);
  assert.deepEqual(computeReedSolomonEcc(block1Data, 18), block1Ecc);

  // Decode UTF-8 byte stream back to original URL
  const dataBytes = [...block0Data, ...block1Data];
  const dataBits = dataBytes.flatMap((b) => Array.from({ length: 8 }, (_, k) => (b >>> (7 - k)) & 1));
  const mode = parseInt(dataBits.slice(0, 4).join(''), 2);
  const len = parseInt(dataBits.slice(4, 12).join(''), 2);
  assert.equal(mode, 0b0100);
  assert.equal(len, payload.length);
  const decodedBytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    decodedBytes[i] = parseInt(dataBits.slice(12 + i * 8, 20 + i * 8).join(''), 2);
  }
  assert.equal(new TextDecoder().decode(decodedBytes), payload);
});

test('renderQrSvg and renderQrSvgDataUri produce valid compact offline SVG for short and V7+ URLs', () => {
  const shortQr = renderQrSvg('https://nilefound.ai.studio/item/x1');
  assert.ok(shortQr.size >= 21 && shortQr.size <= 57);
  assert.equal(shortQr.path, shortQr.paths);
  assert.ok(shortQr.svg.startsWith('<svg '));
  assert.ok(shortQr.svg.includes(`viewBox="0 0 ${shortQr.size + 8} ${shortQr.size + 8}"`));
  assert.ok(shortQr.svg.includes('shape-rendering="crispEdges"'));

  const dataUri = renderQrSvgDataUri('https://nilefound.ai.studio/item/abc123');
  assert.ok(dataUri.startsWith('data:image/svg+xml;charset=utf-8,'));

  // Version 7+ (130 bytes triggers V8-M with BCH version info patterns)
  const longPayload = `https://nilefound.ai.studio/item/${'a'.repeat(100)}`;
  const longQr = renderQrSvg(longPayload);
  assert.ok(longQr.version >= 7);
  assert.equal(longQr.size, 17 + longQr.version * 4);

  // Oversized payload throws clear error
  assert.throws(() => renderQrSvg('x'.repeat(300), { ecLevel: 'M' }), /exceeds Version 10/);
});
