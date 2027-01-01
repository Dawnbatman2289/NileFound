import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface HeaderEntry {
  key: string;
  value: string;
}

interface HostingHeaderRule {
  source: string;
  headers: HeaderEntry[];
}

interface CompositeIndexField {
  fieldPath: string;
  order: string;
}

interface CompositeIndex {
  collectionGroup: string;
  queryScope: string;
  fields: CompositeIndexField[];
}

const firebaseJson = JSON.parse(readFileSync(resolve('firebase.json'), 'utf8')) as {
  firestore: Array<{ database?: string }>;
  hosting: { headers: HostingHeaderRule[] };
};
const indexesJson = JSON.parse(readFileSync(resolve('firestore.indexes.json'), 'utf8')) as {
  indexes: CompositeIndex[];
};

function hasCompositeIndex(collectionGroup: string, fields: Array<[string, string]>): boolean {
  return indexesJson.indexes.some(
    (idx) =>
      idx.collectionGroup === collectionGroup &&
      idx.fields.length === fields.length &&
      fields.every(
        ([fieldPath, order], i) => idx.fields[i]?.fieldPath === fieldPath && idx.fields[i]?.order === order
      )
  );
}

test('firebase.json targets the named Firestore database as an array', () => {
  assert.ok(Array.isArray(firebaseJson.firestore));
  assert.equal(
    firebaseJson.firestore[0]?.database,
    'ai-studio-nilefoundnileuni-e363e16a-01ee-4569-ac1d-fd0a6b4eefbd'
  );
});

test('firestore.indexes.json defines composite query indexes including admin and officer desk indexes', () => {
  assert.ok(Array.isArray(indexesJson.indexes) && indexesJson.indexes.length >= 3);
  assert.ok(
    hasCompositeIndex('auditLogs', [
      ['action', 'ASCENDING'],
      ['createdAt', 'DESCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('items', [
      ['holdingLocation', 'ASCENDING'],
      ['status', 'ASCENDING'],
      ['createdAt', 'DESCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('items', [
      ['type', 'ASCENDING'],
      ['status', 'ASCENDING'],
      ['createdAt', 'DESCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('items', [
      ['status', 'ASCENDING'],
      ['custodyStatus', 'ASCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('claims', [
      ['holdingLocation', 'ASCENDING'],
      ['createdAt', 'DESCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('claims', [
      ['holdingLocation', 'ASCENDING'],
      ['status', 'ASCENDING'],
      ['createdAt', 'DESCENDING'],
    ])
  );
  assert.ok(
    hasCompositeIndex('claims', [
      ['itemId', 'ASCENDING'],
      ['status', 'ASCENDING'],
      ['holdingLocation', 'ASCENDING'],
    ])
  );
  const indexSignatures = indexesJson.indexes.map((idx) =>
    `${idx.collectionGroup}:${idx.queryScope}:${idx.fields.map((f) => `${f.fieldPath}:${f.order}`).join(',')}`
  );
  assert.equal(
    new Set(indexSignatures).size,
    indexSignatures.length,
    'firestore.indexes.json must not contain duplicate composite indexes'
  );
});

test('firebase.json sets COOP same-origin-allow-popups and keeps script-src free of unsafe-inline', () => {
  const globalRule = firebaseJson.hosting.headers.find((rule) => rule.source === '**');
  assert.ok(globalRule, 'Expected global Hosting headers rule for **');

  const coop = globalRule.headers.find((h) => h.key === 'Cross-Origin-Opener-Policy');
  assert.equal(coop?.value, 'same-origin-allow-popups');

  const csp = globalRule.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  const scriptSrc = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('script-src '));
  assert.ok(scriptSrc, 'Expected script-src directive in CSP');
  assert.ok(!scriptSrc.includes("'unsafe-inline'"), 'script-src must not allow unsafe-inline');

  const permissions = globalRule.headers.find((h) => h.key === 'Permissions-Policy')?.value ?? '';
  assert.ok(permissions.includes('camera=()'), 'Permissions-Policy should keep camera=() restricted');
});

test('public/offline.html has no inline onclick, supports dark mode, and loads external offline.js', () => {
  const html = readFileSync(resolve('public/offline.html'), 'utf8');
  assert.ok(!/\bonclick\s*=/i.test(html), 'offline.html must not contain inline onclick handlers');
  assert.ok(html.includes('<script src="/offline.js" defer></script>'));
  assert.ok(html.includes('prefers-color-scheme: dark'));
  assert.ok(html.includes('color-scheme: light dark'));
});

test('public/offline.js and public/theme-init.js exist and are precached in sw.js with raised cache limit', () => {
  assert.ok(existsSync(resolve('public/offline.js')));
  assert.ok(existsSync(resolve('public/theme-init.js')));

  const themeInit = readFileSync(resolve('public/theme-init.js'), 'utf8');
  assert.ok(themeInit.includes("localStorage.getItem('nilefound_theme')"));
  assert.ok(themeInit.includes('prefers-color-scheme: dark'));

  const sw = readFileSync(resolve('public/sw.js'), 'utf8');
  assert.ok(sw.includes("'/offline.js'"));
  assert.ok(sw.includes("'/theme-init.js'"));
  assert.ok(sw.includes('event.waitUntil('));

  const maxMatch = sw.match(/const\s+MAX_CACHE_ENTRIES\s*=\s*(\d+)/);
  assert.ok(maxMatch, 'Expected numeric MAX_CACHE_ENTRIES in public/sw.js');
  assert.ok(Number(maxMatch[1]) >= 100, `Expected MAX_CACHE_ENTRIES >= 100, got ${maxMatch[1]}`);
});

test('public/.well-known/security.txt aligns with SECURITY.md and includes a future Expires timestamp', () => {
  const securityTxt = readFileSync(resolve('public/.well-known/security.txt'), 'utf8');
  assert.ok(!securityTxt.includes('studentaffairs@'));
  assert.ok(!securityTxt.includes('.web.app'));
  assert.ok(
    securityTxt.includes('Contact: https://github.com/Dawnbatman2289/NileFound/security/advisories/new')
  );
  assert.ok(securityTxt.includes('Policy: https://github.com/Dawnbatman2289/NileFound/security/policy'));
  assert.ok(securityTxt.includes('Canonical: https://nilefound.ai.studio/.well-known/security.txt'));

  const expiresMatch = securityTxt.match(/^Expires:\s*(.+)$/m);
  assert.ok(expiresMatch, 'Expected RFC 9116 Expires header');
  const expiresMs = Date.parse(expiresMatch[1].trim());
  assert.ok(Number.isFinite(expiresMs) && expiresMs > Date.now(), 'Expires must be a future timestamp');
});

test('public/favicon.ico is a valid small multi-size ICO and duplicate root favicon.ico is removed', () => {
  assert.equal(existsSync(resolve('favicon.ico')), false, 'Root duplicate favicon.ico should be removed');

  const ico = readFileSync(resolve('public/favicon.ico'));
  assert.equal(ico.subarray(0, 4).toString('hex'), '00000100', 'Expected real ICO magic bytes 00 00 01 00');
  assert.ok(ico.readUInt16LE(4) >= 3, 'Expected multi-size ICO with at least 3 entries');
  assert.ok(ico.byteLength < 15 * 1024, `Expected favicon.ico < 15KB, got ${ico.byteLength} bytes`);
});

test('public/manifest.webmanifest includes expected PWA shortcuts', () => {
  const manifest = JSON.parse(readFileSync(resolve('public/manifest.webmanifest'), 'utf8')) as {
    shortcuts?: Array<{ name?: string; url?: string }>;
  };
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3);
  const urls = manifest.shortcuts.map((s) => s.url);
  assert.ok(urls.includes('/?action=report-lost'));
  assert.ok(urls.includes('/?action=report-found'));
  assert.ok(urls.includes('/?tab=my-activity'));
});

test('scripts/migrate-images.mjs guards legacy migration with startsWith data:image/', () => {
  const script = readFileSync(resolve('scripts/migrate-images.mjs'), 'utf8');
  assert.ok(script.includes("data.imageUrl.startsWith('data:image/')"));
  assert.ok(script.includes('skippedNonDataUrls'));
});

test('storage.rules enforces matching WebP/PNG/JPEG slot filenames and MIME types, and firebase-blueprint.json stays synced', async () => {
  const storageRules = readFileSync(resolve('storage.rules'), 'utf8');
  assert.ok(storageRules.includes("'image/jpeg', 'image/png', 'image/webp'"));
  assert.ok(storageRules.includes('isValidPhotoSlotAndMime(fileName)'));
  assert.ok(storageRules.includes('^(photo|photo_1|photo_2|thumb)\\\\.(jpg|png|webp)$'));
  assert.ok(storageRules.includes("request.resource.contentType == 'image/jpeg'"));
  assert.ok(storageRules.includes("request.resource.contentType == 'image/png'"));
  assert.ok(storageRules.includes("request.resource.contentType == 'image/webp'"));
  assert.ok(storageRules.includes('named database'));

  const { normalizeUploadMime } = await import('../src/services/storage/itemPhotos.ts');
  assert.equal(normalizeUploadMime('image/webp'), 'image/webp');
  assert.equal(normalizeUploadMime('IMAGE/WEBP'), 'image/webp');
  assert.equal(normalizeUploadMime('image/png'), 'image/png');
  assert.equal(normalizeUploadMime('image/jpg'), 'image/jpeg');
  assert.equal(normalizeUploadMime('image/jpeg'), 'image/jpeg');
  assert.equal(normalizeUploadMime(''), 'image/jpeg');

  const blueprint = JSON.parse(readFileSync(resolve('firebase-blueprint.json'), 'utf8')) as {
    entities: {
      Item: { properties: Record<string, { enum?: string[] }> };
      Claim: { properties: Record<string, unknown> };
      AuditLog: { properties: { action: { enum: string[] } } };
      CampusStats?: {
        properties: Record<string, { type?: string; minimum?: number; maximum?: number; format?: string; maxLength?: number }>;
        required?: string[];
      };
    };
    firestore: Record<string, { schema?: string; description?: string }>;
  };
  for (const field of ['refCode', 'intakeChannel', 'brand', 'color']) {
    assert.ok(field in blueprint.entities.Item.properties, `Missing Item.${field} in blueprint`);
  }
  assert.ok('holdingLocation' in blueprint.entities.Claim.properties);
  assert.ok('/items/{itemId}/private/intake' in blueprint.firestore);
  assert.ok('/items/{itemId}/private/details' in blueprint.firestore);
  assert.equal(blueprint.firestore['/items/{itemId}/private/details']?.schema, 'ItemPrivateDetails');
  assert.ok(
    blueprint.firestore['/items/{itemId}/private/details']?.description?.includes('finder_holding'),
    'private/details must document approved claimant finder_holding restriction'
  );
  assert.ok(
    blueprint.firestore['/items/{itemId}/private/details']?.description?.includes('isSecurity()'),
    'private/details must document desk-scoped isSecurity() access'
  );
  assert.equal(
    '/items/{itemId}/private/{docId}' in blueprint.firestore,
    false,
    'Wildcard /items/{itemId}/private/{docId} must not remain in firebase-blueprint.json'
  );
  const campusStatsFields = [
    'totalItems',
    'totalFound',
    'foundReturned',
    'totalReturned',
    'custodyCount',
    'awaitingCustodyCount',
    'pendingClaimsCount',
  ];
  const expectedCampusStatsKeys = [...campusStatsFields, 'updatedAt', 'updatedByUid'].sort();
  assert.ok(blueprint.entities.CampusStats, 'Missing CampusStats entity in firebase-blueprint.json');
  assert.deepEqual(
    Object.keys(blueprint.entities.CampusStats.properties).sort(),
    expectedCampusStatsKeys
  );
  assert.deepEqual([...(blueprint.entities.CampusStats.required ?? [])].sort(), expectedCampusStatsKeys);
  for (const counterField of campusStatsFields) {
    assert.deepEqual(blueprint.entities.CampusStats.properties[counterField], {
      type: 'integer',
      minimum: 0,
      maximum: 1000000,
    });
  }
  assert.equal(blueprint.entities.CampusStats.properties.updatedAt?.format, 'date-time');
  assert.equal(blueprint.entities.CampusStats.properties.updatedByUid?.type, 'string');
  assert.ok('/stats/campus' in blueprint.firestore);
  assert.equal(blueprint.firestore['/stats/campus']?.schema, 'CampusStats');
  assert.ok(blueprint.firestore['/stats/campus']?.description?.includes('get: isStaffOrAdmin()'));
  assert.ok(blueprint.firestore['/stats/campus']?.description?.includes('create/update: isAdmin()'));
  assert.ok(blueprint.firestore['/stats/campus']?.description?.includes('list/delete: false'));
  for (const action of ['item_logged', 'item_edited', 'items_expired', 'direct_handover']) {
    assert.ok(blueprint.entities.AuditLog.properties.action.enum.includes(action));
  }
  for (const cat of ['wallet_cards', 'water_bottle', 'glasses_watch', 'earbuds_audio', 'umbrella']) {
    assert.ok(blueprint.entities.Item.properties.category.enum?.includes(cat));
  }
});
