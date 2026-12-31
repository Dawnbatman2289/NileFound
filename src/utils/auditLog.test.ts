import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAuditSummary } from '../services/firestore/auditLogs.ts';
import { resolveAuditActorRole } from './admin.ts';

test('sanitizeAuditSummary strips email addresses, @ symbols, leading formula prefixes, and clamps length', () => {
  const cleaned = sanitizeAuditSummary('Approved claim for student.name@nileuniversity.edu.ng on Casio calculator');
  assert.ok(!cleaned.includes('@'));
  assert.ok(cleaned.includes('[redacted]'));
  assert.ok(cleaned.includes('Casio calculator'));
  assert.equal(sanitizeAuditSummary(''), 'Campus moderation action');
  assert.equal(sanitizeAuditSummary('=HYPERLINK("bad")'), 'HYPERLINK("bad")');
  assert.equal(sanitizeAuditSummary('\n+SUM(A1)'), 'SUM(A1)');
  assert.equal(sanitizeAuditSummary('-12345'), '12345');
  assert.equal(sanitizeAuditSummary('a'.repeat(300)).length, 240);
});

test('resolveAuditActorRole maps delegated admins to admin and preserves other roles', () => {
  assert.equal(resolveAuditActorRole({ role: 'student', isAdmin: true }), 'admin');
  assert.equal(resolveAuditActorRole({ role: 'security', isAdmin: true }), 'admin');
  assert.equal(resolveAuditActorRole({ role: 'admin', isAdmin: false }), 'admin');
  assert.equal(resolveAuditActorRole({ role: 'security' }), 'security');
  assert.equal(resolveAuditActorRole({ role: 'staff' }), 'staff');
  assert.equal(resolveAuditActorRole({ role: 'student' }), 'student');
  assert.equal(resolveAuditActorRole(null), 'student');
  assert.equal(resolveAuditActorRole(undefined), 'student');
});
