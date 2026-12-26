import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAuditSummary } from '../services/firestore/auditLogs.ts';

test('sanitizeAuditSummary strips email addresses and @ symbols and clamps length', () => {
  const cleaned = sanitizeAuditSummary('Approved claim for student.name@nileuniversity.edu.ng on Casio calculator');
  assert.ok(!cleaned.includes('@'));
  assert.ok(cleaned.includes('[redacted]'));
  assert.ok(cleaned.includes('Casio calculator'));
  assert.equal(sanitizeAuditSummary(''), 'Campus moderation action');
  assert.equal(sanitizeAuditSummary('a'.repeat(300)).length, 240);
});
