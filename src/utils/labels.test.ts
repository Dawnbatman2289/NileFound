import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuditActionLabel,
  formatCategoryLabel,
  formatHandoverMethodLabel,
  formatHoldingLocationHint,
  formatHoldingLocationLabel,
  formatHoldingLocationShort,
  formatIntakeChannelLabel,
  formatItemStatusLabel,
} from './labels.ts';
import { CATEGORIES } from '../config/catalog.ts';
import { DESK_HOLDING_LOCATIONS, SECURITY_AUDIT_ACTIONS } from '../types/index.ts';

test('formatHoldingLocation helpers return human labels and neutral hints for all 5 desks', () => {
  for (const desk of ['finder_holding', ...DESK_HOLDING_LOCATIONS] as const) {
    const label = formatHoldingLocationLabel(desk);
    const shortLabel = formatHoldingLocationShort(desk);
    const hint = formatHoldingLocationHint(desk);
    assert.ok(!label.includes('_'), `raw enum leaked in label: ${label}`);
    assert.ok(!shortLabel.includes('_'), `raw enum leaked in shortLabel: ${shortLabel}`);
    assert.ok(hint.length >= 10);
  }
  assert.equal(formatHoldingLocationLabel('security_main_gate'), 'Main Gate Security Post');
  assert.equal(formatHoldingLocationShort('library_desk'), 'Main Library');
  assert.equal(formatHoldingLocationLabel(null), 'Campus Desk');
});

test('formatCategoryLabel covers all 15 synced categories with no raw underscores', () => {
  assert.equal(CATEGORIES.length, 15);
  for (const cat of CATEGORIES) {
    const label = formatCategoryLabel(cat.id);
    assert.equal(label, cat.label);
    assert.ok(!label.includes('_'));
  }
  assert.equal(formatCategoryLabel('wallet_cards'), 'Wallet / Purse / ATM Card');
  assert.equal(formatCategoryLabel('earbuds_audio'), 'Earbuds / Headphones');
});

test('status, intake channel, handover method, and all 10 audit action labels avoid raw enum strings', () => {
  for (const status of ['open', 'claim_requested', 'verified', 'returned', 'expired'] as const) {
    assert.ok(!formatItemStatusLabel(status).includes('_'));
  }
  for (const channel of ['student_post', 'desk_walkin', 'phone', 'whatsapp', 'email', 'patrol'] as const) {
    assert.ok(!formatIntakeChannelLabel(channel).includes('_'));
  }
  for (const method of ['student_id', 'staff_id', 'verification_question', 'serial_match', 'other'] as const) {
    assert.ok(!formatHandoverMethodLabel(method).includes('_'));
  }
  assert.equal(SECURITY_AUDIT_ACTIONS.length, 9);
  for (const action of [...SECURITY_AUDIT_ACTIONS, 'role_changed'] as const) {
    assert.ok(!formatAuditActionLabel(action).includes('_'));
  }
  assert.equal(formatAuditActionLabel('direct_handover'), 'Direct Handover');
  assert.equal(formatAuditActionLabel('item_logged'), 'Item Logged');
  assert.equal(formatAuditActionLabel('custom_unknown_value'), 'Custom Unknown Value');
});
