/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICER_INTAKE_PRESETS,
  buildInitialReportFields,
  resolveDefaultHoldingLocation,
} from './reportPresets.ts';
import { detectPii } from './piiDetector.ts';

test('buildInitialReportFields defaults security officers to found gate custody and staff to safe defaults', () => {
  const officerDefaults = buildInitialReportFields(null, 'security');
  assert.equal(officerDefaults.type, 'found');
  assert.equal(officerDefaults.location, 'Main Campus Gate');
  assert.equal(officerDefaults.holdingLocation, 'security_main_gate');

  const staffLostDefaults = buildInitialReportFields(null, 'staff');
  assert.equal(staffLostDefaults.type, 'lost');
  assert.equal(staffLostDefaults.holdingLocation, 'finder_holding');

  const prefilled = buildInitialReportFields({ type: 'found', holdingLocation: 'library_desk' }, 'admin');
  assert.equal(prefilled.type, 'found');
  assert.equal(prefilled.holdingLocation, 'library_desk');
});

test('resolveDefaultHoldingLocation enforces main gate custody for found student IDs', () => {
  assert.equal(resolveDefaultHoldingLocation('found', 'student_id', 'student', 'finder_holding'), 'security_main_gate');
  assert.equal(resolveDefaultHoldingLocation('found', 'phone_tech', 'staff'), 'faculty_officer');
  assert.equal(resolveDefaultHoldingLocation('found', 'keys', 'security'), 'security_main_gate');
});

test('all officer intake presets include both found and lost items and are free of PII patterns', () => {
  const hasFound = OFFICER_INTAKE_PRESETS.some((p) => p.type === 'found');
  const hasLost = OFFICER_INTAKE_PRESETS.some((p) => p.type === 'lost');
  assert.equal(hasFound, true);
  assert.equal(hasLost, true);

  for (const preset of OFFICER_INTAKE_PRESETS) {
    assert.equal(detectPii(preset.title).hasPii, false, `Preset title flagged: ${preset.id}`);
    assert.equal(detectPii(preset.descriptionHint).hasPii, false, `Preset description flagged: ${preset.id}`);
    if (preset.verificationQuestion) {
      assert.equal(detectPii(preset.verificationQuestion).hasPii, false, `Preset question flagged: ${preset.id}`);
    }
  }
});

test('generateRefCode produces Firestore-safe NF-YYYY-XXXX codes deterministically and randomly', async () => {
  const { generateRefCode } = await import('./reportPresets.ts');
  const fixedDate = new Date('2026-12-31T10:00:00Z');
  const seededA = generateRefCode(fixedDate, 'item-abc');
  const seededB = generateRefCode(fixedDate, 'item-abc');
  assert.equal(seededA, seededB);
  assert.match(seededA, /^NF-2026-[A-Z0-9]{4}$/);
  assert.ok(seededA.length <= 24);

  const randomCode = generateRefCode(fixedDate);
  assert.match(randomCode, /^NF-2026-[A-Z0-9]{4}$/);
});
