import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPii } from './piiDetector.ts';
import { formatDateDDMMYYYY, formatRelativeTime } from './dateFormatter.ts';

test('detectPii catches matric numbers in various formats', () => {
  const res = detectPii('My matric is 23/0481 please return');
  assert.equal(res.hasPii, true);
  assert.equal(res.type, 'matric');
  assert.ok(res.errorMessage?.includes('matric number'));
  assert.equal(detectPii('24/ENG/0192 is on the ID').hasPii, true);
  assert.equal(detectPii('Matric starts with 23/1234').hasPii, true);
  const nineDigit = detectPii('ID number 201203045 was written inside');
  assert.equal(nineDigit.hasPii, true);
  assert.equal(nineDigit.type, 'matric');
  assert.equal(detectPii('Casio FX-991EX calculator').hasPii, false);
});

test('detectPii catches Nigerian phone numbers including grouped formats', () => {
  const res = detectPii('Call me at 08012345678 if found');
  assert.equal(res.hasPii, true);
  assert.equal(res.type, 'phone');
  assert.ok(res.errorMessage?.includes('phone number'));
  assert.equal(detectPii('Reach me on +2348031234567').hasPii, true);
  assert.equal(detectPii('Reach me on 2348031234567').hasPii, true);
  assert.equal(detectPii('0909-876-5432 or WhatsApp me').hasPii, true);
  assert.equal(detectPii('080 3123 4567 call me').hasPii, true);
  assert.equal(detectPii('0803 123 45 67 whatsapp').hasPii, true);
  assert.equal(detectPii('+234 803 123 4567').hasPii, true);
  assert.equal(detectPii('+234 80 3123 4567').hasPii, true);
  assert.equal(detectPii('Found at gate around 2:30pm').hasPii, false);
});

test('scrubPiiText redacts emails, grouped phones, and matric numbers', async () => {
  const { scrubPiiText } = await import('./piiDetector.ts');
  const scrubbed = scrubPiiText('Call 0803 123 45 67, email user@nileuniversity.edu.ng, matric 23/ENG/0192');
  assert.ok(!scrubbed.includes('0803 123 45 67'));
  assert.ok(!scrubbed.includes('user@nileuniversity.edu.ng'));
  assert.ok(!scrubbed.includes('23/ENG/0192'));
  assert.ok(scrubbed.includes('[redacted-phone]'));
  assert.ok(scrubbed.includes('[redacted-email]'));
  assert.ok(scrubbed.includes('[redacted-matric]'));
});

test('detectPii catches email addresses', () => {
  const res = detectPii('Email me at student@nileuniversity.edu.ng');
  assert.equal(res.hasPii, true);
  assert.equal(res.type, 'email');
  assert.ok(res.errorMessage?.includes('email address'));
  assert.equal(detectPii('Contact john@gmail.example.com').hasPii, true);
  assert.equal(detectPii('Blue backpack found in Ubangi').hasPii, false);
});

test('formatDateDDMMYYYY formats dates in DD/MM/YYYY format', () => {
  assert.equal(formatDateDDMMYYYY('2026-10-24'), '24/10/2026');
  assert.equal(formatDateDDMMYYYY('2026-10-24T08:00:00Z'), '24/10/2026');
  assert.equal(formatDateDDMMYYYY('2026-11-12'), '12/11/2026');
});

test('formatRelativeTime falls back to DD/MM/YYYY when clock skew exceeds 60 seconds in the future', () => {
  const futureDate = new Date(Date.now() + 5 * 60 * 1000);
  assert.equal(formatRelativeTime(futureDate), formatDateDDMMYYYY(futureDate));
});
