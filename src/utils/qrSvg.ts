/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure TypeScript, zero-dependency, offline ISO/IEC 18004 QR Code SVG generator.
 * Supports byte mode (UTF-8), Versions 1-10, Error Correction Level M (15%) or L (7%),
 * Reed-Solomon GF(256), standard alignment patterns, BCH(15,5) format info, BCH(18,6)
 * version info (V7-V10), all 8 mask patterns, and ISO penalty scoring.
 */

export type QrErrorCorrectionLevel = 'L' | 'M';

export interface QrSvgResult {
  /** Module matrix dimension (e.g. 21 for V1, 25 for V2, ..., 57 for V10). */
  size: number;
  /** Selected QR version (1..10). */
  version: number;
  /** Compact SVG path data (`M x y h w v 1 h -w z`) in module coordinates. */
  path: string;
  /** Alias for `path` matching PROJECT.md contract consumers. */
  paths: string;
  /** Standalone SVG markup with quiet zone included. */
  svg: string;
}

interface BlockSpec {
  ecPerBlock: number;
  g1Count: number;
  g1Data: number;
  g2Count: number;
  g2Data: number;
  remBits: number;
  byteCountBits: 8 | 16;
  align: readonly number[];
}

// ISO/IEC 18004 Table 9 + Annex E (Versions 1-10, Level M).
const VERSION_SPECS_M: readonly BlockSpec[] = [
  { ecPerBlock: 10, g1Count: 1, g1Data: 16, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [] }, // V1 (21)
  { ecPerBlock: 16, g1Count: 1, g1Data: 28, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 18] }, // V2 (25)
  { ecPerBlock: 26, g1Count: 1, g1Data: 44, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 22] }, // V3 (29)
  { ecPerBlock: 18, g1Count: 2, g1Data: 32, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 26] }, // V4 (33)
  { ecPerBlock: 24, g1Count: 2, g1Data: 43, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 30] }, // V5 (37)
  { ecPerBlock: 16, g1Count: 4, g1Data: 27, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 34] }, // V6 (41)
  { ecPerBlock: 18, g1Count: 4, g1Data: 31, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [6, 22, 38] }, // V7 (45)
  { ecPerBlock: 22, g1Count: 2, g1Data: 38, g2Count: 2, g2Data: 39, remBits: 0, byteCountBits: 8, align: [6, 24, 42] }, // V8 (49)
  { ecPerBlock: 22, g1Count: 3, g1Data: 36, g2Count: 2, g2Data: 37, remBits: 0, byteCountBits: 8, align: [6, 26, 46] }, // V9 (53)
  { ecPerBlock: 26, g1Count: 4, g1Data: 43, g2Count: 1, g2Data: 44, remBits: 0, byteCountBits: 16, align: [6, 28, 50] }, // V10 (57)
];

// ISO/IEC 18004 Table 9 + Annex E (Versions 1-10, Level L).
const VERSION_SPECS_L: readonly BlockSpec[] = [
  { ecPerBlock: 7, g1Count: 1, g1Data: 19, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [] }, // V1
  { ecPerBlock: 10, g1Count: 1, g1Data: 34, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 18] }, // V2
  { ecPerBlock: 15, g1Count: 1, g1Data: 55, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 22] }, // V3
  { ecPerBlock: 20, g1Count: 1, g1Data: 80, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 26] }, // V4
  { ecPerBlock: 26, g1Count: 1, g1Data: 108, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 30] }, // V5
  { ecPerBlock: 18, g1Count: 2, g1Data: 68, g2Count: 0, g2Data: 0, remBits: 7, byteCountBits: 8, align: [6, 34] }, // V6
  { ecPerBlock: 20, g1Count: 2, g1Data: 78, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [6, 22, 38] }, // V7
  { ecPerBlock: 24, g1Count: 2, g1Data: 97, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [6, 24, 42] }, // V8
  { ecPerBlock: 30, g1Count: 2, g1Data: 116, g2Count: 0, g2Data: 0, remBits: 0, byteCountBits: 8, align: [6, 26, 46] }, // V9
  { ecPerBlock: 18, g1Count: 2, g1Data: 68, g2Count: 2, g2Data: 69, remBits: 0, byteCountBits: 16, align: [6, 28, 50] }, // V10
];

// GF(256) exp/log tables with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1).
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p: Uint8Array, q: Uint8Array): Uint8Array {
  const out = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i += 1) {
    for (let j = 0; j < q.length; j += 1) {
      out[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return out;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let gen = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    gen = new Uint8Array(polyMul(gen, new Uint8Array([1, GF_EXP[i]])));
  }
  return gen;
}

/** Computes Reed-Solomon error correction codewords for a data block. */
export function computeReedSolomonEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const msg = new Uint8Array(data.length + ecCount);
  msg.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = msg[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j += 1) {
      msg[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return msg.slice(data.length);
}

function bchRemainder(value: number, divisor: number, dataBits: number): number {
  const divMsb = 31 - Math.clz32(divisor);
  let v = value << divMsb;
  for (let i = dataBits - 1; i >= 0; i -= 1) {
    if ((v >>> (i + divMsb)) & 1) {
      v ^= divisor << i;
    }
  }
  return v;
}

/** Computes the 15-bit masked BCH(15,5) QR format information word. */
export function computeFormatInfo(ecLevel: QrErrorCorrectionLevel, maskId: number): number {
  const ecBits = ecLevel === 'L' ? 0b01 : 0b00;
  const data = (ecBits << 3) | (maskId & 0b111);
  const rem = bchRemainder(data, 0x537, 5);
  return ((data << 10) | rem) ^ 0x5412;
}

/** Computes the 18-bit BCH(18,6) QR version information word (V7-V40). */
export function computeVersionInfo(version: number): number {
  const rem = bchRemainder(version, 0x1f25, 6);
  return (version << 12) | rem;
}

function encodeUtf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  // Safe pure-JS fallback
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function selectVersion(byteLen: number, ecLevel: QrErrorCorrectionLevel): { version: number; spec: BlockSpec } {
  const specs = ecLevel === 'L' ? VERSION_SPECS_L : VERSION_SPECS_M;
  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const totalDataBytes = spec.g1Count * spec.g1Data + spec.g2Count * spec.g2Data;
    const headerBits = 4 + spec.byteCountBits;
    const maxBytes = Math.floor((totalDataBytes * 8 - headerBits) / 8);
    if (byteLen <= maxBytes) {
      return { version: i + 1, spec };
    }
  }
  throw new Error(`QR payload (${byteLen} bytes) exceeds Version 10 (${ecLevel}) capacity.`);
}

function buildCodewords(bytes: Uint8Array, spec: BlockSpec): Uint8Array {
  const totalDataBytes = spec.g1Count * spec.g1Data + spec.g2Count * spec.g2Data;
  const bits: number[] = [];
  const pushBits = (val: number, count: number) => {
    for (let i = count - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + byte length
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.byteCountBits);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const capacityBits = totalDataBytes * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const dataStream = new Uint8Array(totalDataBytes);
  const writtenBytes = bits.length / 8;
  for (let i = 0; i < writtenBytes; i += 1) {
    let b = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      b = (b << 1) | bits[i * 8 + bit];
    }
    dataStream[i] = b;
  }
  // Alternate pad codewords 0xEC, 0x11
  for (let i = writtenBytes; i < totalDataBytes; i += 1) {
    dataStream[i] = (i - writtenBytes) % 2 === 0 ? 0xec : 0x11;
  }

  // Split into RS blocks
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Count; i += 1) {
    const block = dataStream.slice(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    dataBlocks.push(block);
    eccBlocks.push(computeReedSolomonEcc(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Count; i += 1) {
    const block = dataStream.slice(offset, offset + spec.g2Data);
    offset += spec.g2Data;
    dataBlocks.push(block);
    eccBlocks.push(computeReedSolomonEcc(block, spec.ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  const totalBlocks = spec.g1Count + spec.g2Count;
  const interleaved = new Uint8Array(totalDataBytes + totalBlocks * spec.ecPerBlock);
  let pos = 0;
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      if (i < dataBlocks[b].length) {
        interleaved[pos++] = dataBlocks[b][i];
      }
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      interleaved[pos++] = eccBlocks[b][i];
    }
  }
  return interleaved;
}

function createEmptyMatrix(size: number): { modules: Uint8Array[]; reserved: Uint8Array[] } {
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));
  return { modules, reserved };
}

function setFunctionModule(
  modules: Uint8Array[],
  reserved: Uint8Array[],
  r: number,
  c: number,
  dark: boolean
): void {
  modules[r][c] = dark ? 1 : 0;
  reserved[r][c] = 1;
}

function drawFinderPattern(
  modules: Uint8Array[],
  reserved: Uint8Array[],
  top: number,
  left: number,
  size: number
): void {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const isBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
      const isCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setFunctionModule(modules, reserved, r, c, isBorder || isCore);
    }
  }
}

function drawAlignmentPattern(
  modules: Uint8Array[],
  reserved: Uint8Array[],
  centerR: number,
  centerC: number
): void {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(modules, reserved, centerR + dr, centerC + dc, dist !== 1);
    }
  }
}

function reserveFormatAreas(modules: Uint8Array[], reserved: Uint8Array[], size: number): void {
  // Top-left horizontal & vertical format strips
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunctionModule(modules, reserved, 8, i, false);
      setFunctionModule(modules, reserved, i, 8, false);
    }
  }
  // Bottom-left vertical strip + dark module
  for (let r = size - 7; r < size; r += 1) {
    setFunctionModule(modules, reserved, r, 8, false);
  }
  setFunctionModule(modules, reserved, size - 8, 8, true);
  // Top-right horizontal strip
  for (let c = size - 8; c < size; c += 1) {
    setFunctionModule(modules, reserved, 8, c, false);
  }
}

function drawVersionInfo(modules: Uint8Array[], reserved: Uint8Array[], version: number, size: number): void {
  if (version < 7) return;
  const bits = computeVersionInfo(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    const r = Math.floor(i / 3);
    const c = size - 11 + (i % 3);
    setFunctionModule(modules, reserved, r, c, dark);
    setFunctionModule(modules, reserved, c, r, dark);
  }
}

function writeFormatInfo(modules: Uint8Array[], ecLevel: QrErrorCorrectionLevel, maskId: number, size: number): void {
  const format = computeFormatInfo(ecLevel, maskId);
  const bitAt = (idx: number) => ((format >>> idx) & 1) === 1;

  // Copy 1: around top-left finder
  const copy1Coords: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i += 1) {
    const [r, c] = copy1Coords[i];
    modules[r][c] = bitAt(14 - i) ? 1 : 0;
  }

  // Copy 2: bottom-left vertical + top-right horizontal
  for (let i = 0; i < 7; i += 1) {
    modules[size - 1 - i][8] = bitAt(14 - i) ? 1 : 0;
  }
  modules[size - 8][8] = 1; // Always dark module
  for (let i = 0; i < 8; i += 1) {
    modules[8][size - 8 + i] = bitAt(7 - i) ? 1 : 0;
  }
}

function placeDataBits(modules: Uint8Array[], reserved: Uint8Array[], codewords: Uint8Array, size: number): void {
  const totalBits = codewords.length * 8;
  let bitIdx = 0;
  let upward = true;

  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1; // Skip vertical timing column
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = rightCol - dx;
        if (reserved[r][c]) continue;
        let dark = 0;
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >>> 3];
          dark = (byte >>> (7 - (bitIdx & 7))) & 1;
          bitIdx += 1;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

function maskMatches(maskId: number, r: number, c: number): boolean {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function applyMask(base: Uint8Array[], reserved: Uint8Array[], maskId: number, size: number): Uint8Array[] {
  const out = base.map((row) => new Uint8Array(row));
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!reserved[r][c] && maskMatches(maskId, r, c)) {
        out[r][c] ^= 1;
      }
    }
  }
  return out;
}

function scorePenalty(modules: Uint8Array[], size: number): number {
  let penalty = 0;

  // Rule N1: consecutive runs of >= 5 same-color modules (row & col)
  const scoreLine = (get: (i: number) => number) => {
    let runColor = get(0);
    let runLen = 1;
    for (let i = 1; i < size; i += 1) {
      const v = get(i);
      if (v === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = v;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  };
  for (let r = 0; r < size; r += 1) scoreLine((c) => modules[r][c]);
  for (let c = 0; c < size; c += 1) scoreLine((r) => modules[r][c]);

  // Rule N2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule N3: finder-like 1:1:3:1:1 patterns bordered by 4 light modules
  const hasFinderLike = (arr: Uint8Array | number[]): number => {
    let count = 0;
    for (let i = 0; i <= arr.length - 11; i += 1) {
      const p1 =
        arr[i] === 1 && arr[i + 1] === 0 && arr[i + 2] === 1 && arr[i + 3] === 1 && arr[i + 4] === 1 &&
        arr[i + 5] === 0 && arr[i + 6] === 1 &&
        arr[i + 7] === 0 && arr[i + 8] === 0 && arr[i + 9] === 0 && arr[i + 10] === 0;
      const p2 =
        arr[i] === 0 && arr[i + 1] === 0 && arr[i + 2] === 0 && arr[i + 3] === 0 &&
        arr[i + 4] === 1 && arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 1 && arr[i + 8] === 1 &&
        arr[i + 9] === 0 && arr[i + 10] === 1;
      if (p1 || p2) count += 40;
    }
    return count;
  };
  const colBuf = new Uint8Array(size);
  for (let r = 0; r < size; r += 1) penalty += hasFinderLike(modules[r]);
  for (let c = 0; c < size; c += 1) {
    for (let r = 0; r < size; r += 1) colBuf[r] = modules[r][c];
    penalty += hasFinderLike(colBuf);
  }

  // Rule N4: dark module balance around 50%
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) darkCount += modules[r][c];
  }
  const percent = (darkCount * 100) / (size * size);
  const steps = Math.floor(Math.abs(percent - 50) / 5);
  penalty += steps * 10;

  return penalty;
}

/** Encodes text into a verified ISO/IEC 18004 QR module matrix (0 = light, 1 = dark). */
export function encodeQrMatrix(
  text: string,
  ecLevel: QrErrorCorrectionLevel = 'M'
): { version: number; size: number; modules: Uint8Array[]; maskId: number } {
  const bytes = encodeUtf8Bytes(text);
  const { version, spec } = selectVersion(bytes.length, ecLevel);
  const size = 17 + version * 4;
  const codewords = buildCodewords(bytes, spec);

  const { modules: base, reserved } = createEmptyMatrix(size);

  // Finder patterns + separators
  drawFinderPattern(base, reserved, 0, 0, size);
  drawFinderPattern(base, reserved, 0, size - 7, size);
  drawFinderPattern(base, reserved, size - 7, 0, size);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const dark = i % 2 === 0;
    setFunctionModule(base, reserved, 6, i, dark);
    setFunctionModule(base, reserved, i, 6, dark);
  }

  // Alignment patterns (skip corners overlapping finder patterns)
  for (const r of spec.align) {
    for (const c of spec.align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
        continue;
      }
      drawAlignmentPattern(base, reserved, r, c);
    }
  }

  reserveFormatAreas(base, reserved, size);
  drawVersionInfo(base, reserved, version, size);
  placeDataBits(base, reserved, codewords, size);

  let bestMask = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestMatrix: Uint8Array[] = base;

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = applyMask(base, reserved, maskId, size);
    writeFormatInfo(candidate, ecLevel, maskId, size);
    const score = scorePenalty(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = maskId;
      bestMatrix = candidate;
    }
  }

  return { version, size, modules: bestMatrix, maskId: bestMask };
}

function matrixToSvgPath(modules: Uint8Array[], size: number, quietZone: number): string {
  const parts: string[] = [];
  for (let r = 0; r < size; r += 1) {
    let c = 0;
    while (c < size) {
      if (modules[r][c] === 0) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < size && modules[r][c] === 1) c += 1;
      const runLen = c - start;
      parts.push(`M${start + quietZone} ${r + quietZone}h${runLen}v1h-${runLen}z`);
    }
  }
  return parts.join('');
}

/**
 * Generates an offline, standards-compliant SVG QR code for any URL or short text
 * up to Version 10 capacity (213 UTF-8 bytes at ECC-M, 271 bytes at ECC-L).
 */
export function renderQrSvg(
  text: string,
  options: { ecLevel?: QrErrorCorrectionLevel; quietZone?: number; fgColor?: string; bgColor?: string } = {}
): QrSvgResult {
  const ecLevel = options.ecLevel ?? 'M';
  const quietZone = Math.max(0, Math.min(8, options.quietZone ?? 4));
  const fgColor = options.fgColor ?? '#1F1B16';
  const bgColor = options.bgColor ?? '#FFFFFF';

  const { version, size, modules } = encodeQrMatrix(text, ecLevel);
  const viewSize = size + quietZone * 2;
  const path = matrixToSvgPath(modules, size, quietZone);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${viewSize}" height="${viewSize}" fill="${bgColor}"/>` +
    `<path d="${path}" fill="${fgColor}"/>` +
    `</svg>`;

  return { size, version, path, paths: path, svg };
}

/** Returns an SVG data URI suitable for `<img src={...} />` offline with zero network calls. */
export function renderQrSvgDataUri(
  text: string,
  options?: { ecLevel?: QrErrorCorrectionLevel; quietZone?: number; fgColor?: string; bgColor?: string }
): string {
  const { svg } = renderQrSvg(text, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
