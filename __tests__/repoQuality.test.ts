import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

test('source and test files contain no explicit any types', () => {
  const files = [...collectTsFiles('src'), ...collectTsFiles('__tests__')].filter(
    (f) => !f.endsWith('repoQuality.test.ts')
  );
  const violations: string[] = [];
  const anyPattern = /:\s*any\b|\bas\s+any\b|<any>/;

  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (anyPattern.test(line)) {
        violations.push(`${file}:${idx + 1}: ${line.trim()}`);
      }
    });
  }

  assert.deepEqual(violations, []);
});

test('README.md does not list nonexistent Motion dependency', () => {
  const readme = readFileSync('README.md', 'utf8');
  const techStackMatch = readme.match(/## Tech stack\s+([\s\S]*?)(?:\n## |$)/);
  assert.ok(techStackMatch, 'README.md should include a Tech stack section');
  assert.doesNotMatch(techStackMatch[1], /\bMotion\b/);
  assert.doesNotMatch(readme, /\bframer-motion\b/i);
});

test('docs/campus-qr-poster.html has no inline onclick or inline script body', () => {
  const posterHtml = readFileSync('docs/campus-qr-poster.html', 'utf8');
  assert.doesNotMatch(posterHtml, /\bonclick\s*=/i);
  assert.match(posterHtml, /<script\s+src="\.\/campus-qr-poster\.js"\s+defer><\/script>/i);
  const inlineScripts = [...posterHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(
    (m) => !/\bsrc\s*=/i.test(m[1]) && m[2].trim().length > 0
  );
  assert.deepEqual(inlineScripts, []);
});

test('src/ contains zero legacy low-contrast #199595 dark teal occurrences', () => {
  const files = collectTsFiles('src');
  const violations: string[] = [];

  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/#199595\b/i.test(line)) {
        violations.push(`${file}:${idx + 1}: ${line.trim()}`);
      }
    });
  }

  assert.deepEqual(violations, []);
});

test('src/index.css uses case-by-case reduced motion and top-layer @starting-style transitions', () => {
  const css = readFileSync('src/index.css', 'utf8');
  assert.doesNotMatch(css, /animation-duration:\s*0\.01ms/i);
  assert.match(css, /@starting-style/);
  assert.match(css, /transition-behavior:\s*allow-discrete/);
  assert.match(css, /prefers-reduced-motion:\s*no-preference/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
