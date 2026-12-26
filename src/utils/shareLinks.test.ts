import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseItemIdFromPath,
  buildItemShareUrl,
  getSanitizedPublicTitle,
  buildWhatsAppItemShareUrl,
  buildWhatsAppHandoverFollowUpUrl,
} from './shareLinks.ts';

test('parseItemIdFromPath extracts valid /item/:id slugs and rejects invalid paths', () => {
  assert.equal(parseItemIdFromPath('/item/abc_123-XYZ'), 'abc_123-XYZ');
  assert.equal(parseItemIdFromPath('/item/item42/'), 'item42');
  assert.equal(parseItemIdFromPath('/'), null);
  assert.equal(parseItemIdFromPath('/items/abc'), null);
  assert.equal(parseItemIdFromPath('/item/bad/extra'), null);
  assert.equal(parseItemIdFromPath('/item/bad%20space'), null);
});

test('getSanitizedPublicTitle redacts student_id titles to generic non-PII labels', () => {
  assert.equal(
    getSanitizedPublicTitle({ title: 'ID Card for John Doe 23/0481', type: 'found', category: 'student_id' }),
    'A student ID card was found'
  );
  assert.equal(
    getSanitizedPublicTitle({ title: 'My ID 2023/10293', type: 'lost', category: 'student_id' }),
    'A student ID card was reported lost'
  );
  assert.equal(
    getSanitizedPublicTitle({ title: 'Black Casio Calculator', type: 'found', category: 'calculator' }),
    'Black Casio Calculator'
  );
});

test('buildWhatsAppItemShareUrl generates PII-safe WhatsApp share URL with deep link', () => {
  const url = buildWhatsAppItemShareUrl(
    {
      id: 'item99',
      title: 'Student ID John Doe',
      type: 'found',
      category: 'student_id',
      location: 'Main Campus Gate',
    },
    'https://nilefound.web.app'
  );
  assert.ok(url.startsWith('https://wa.me/?text='));
  const decoded = decodeURIComponent(url.replace('https://wa.me/?text=', ''));
  assert.ok(decoded.includes('A student ID card was found'));
  assert.ok(!decoded.includes('John Doe'));
  assert.ok(decoded.includes('https://nilefound.web.app/item/item99'));
  assert.equal(buildItemShareUrl('item99', 'https://nilefound.web.app'), 'https://nilefound.web.app/item/item99');
});

test('buildWhatsAppHandoverFollowUpUrl links back to the item deep link', () => {
  const url = buildWhatsAppHandoverFollowUpUrl('Black HP Charger', 'chg01', 'https://nilefound.web.app');
  const decoded = decodeURIComponent(url.replace('https://wa.me/?text=', ''));
  assert.ok(decoded.includes('Black HP Charger'));
  assert.ok(decoded.includes('https://nilefound.web.app/item/chg01'));
});
