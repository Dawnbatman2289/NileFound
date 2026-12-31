/**
 * Campus location list, "Other place" handling, filtering, matching and report validation.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getUnlistedLocationCounts,
  isCustomLocation,
  isListedLocation,
  MAX_CUSTOM_LOCATION_LENGTH,
  NILE_CAMPUS_LOCATIONS,
  NILE_LOCATION_GROUPS,
  normalizeCustomLocation,
  OTHER_LOCATION_FILTER_VALUE,
  OTHER_LOCATION_VALUE,
} from '../src/config/locations.ts';
import { filterCampusItems } from '../src/utils/feedFilters.ts';
import { calculateLocationProximity } from '../src/utils/matching.ts';
import { validateReportInputs } from '../src/hooks/useReportDraft.ts';
import { DEMO_ITEMS } from '../src/data/mockItems.ts';
import type { CampusItem } from '../src/types/index.ts';

// Reports already saved in Firestore store these exact strings. They must never be renamed or removed.
const LEGACY_LOCATIONS = [
  'Congo House (Engineering & Computing)',
  'Volta Building (Health Sciences)',
  'Limpopo Bay (Law & Postgrad)',
  'Niger House',
  'Ubangi House (STEM Labs)',
  'Block A',
  'Block B',
  'Block C',
  'Red Volta Hostel',
  'Blue Nile Hostel',
  'Orange Hostel',
  'Zambezi Hostel',
  'Lake Chad Hostel',
  'Asokoro Hostel',
  'Victoria Estate Hostels',
  'Moat Haven Estate',
  'Nile House (Admin)',
  'Nile Main Library',
  'University Clinic',
  'Student Centre',
  'Sports Complex',
  'Central Cafeteria',
  'Picnic Arena & Love Garden',
  'Mini Marts',
  'Main Campus Gate',
];

const item = (location: string, overrides: Partial<CampusItem> = {}): CampusItem =>
  ({
    id: `item-${location}`,
    type: 'lost',
    title: 'Black wallet',
    category: 'other',
    description: 'Lost it.',
    location,
    status: 'open',
    createdAt: new Date().toISOString(),
    ...overrides,
  }) as CampusItem;

test('every legacy location is still in the list', () => {
  for (const legacy of LEGACY_LOCATIONS) {
    assert.ok(isListedLocation(legacy), `missing legacy location: ${legacy}`);
  }
});

test('location list has no duplicates, empty groups, or blank/oversized names', () => {
  assert.equal(new Set(NILE_CAMPUS_LOCATIONS).size, NILE_CAMPUS_LOCATIONS.length);
  for (const group of NILE_LOCATION_GROUPS) {
    assert.ok(group.locations.length > 0, `empty group: ${group.label}`);
  }
  for (const loc of NILE_CAMPUS_LOCATIONS) {
    assert.equal(loc, loc.trim());
    assert.ok(loc.length >= 2 && loc.length <= MAX_CUSTOM_LOCATION_LENGTH, `bad length: ${loc}`);
    assert.notEqual(loc, OTHER_LOCATION_VALUE);
  }
});

test('listed and custom locations are told apart', () => {
  assert.equal(isListedLocation('Block A'), true);
  assert.equal(isListedLocation('Faculty of Law corridor'), false);
  assert.equal(isCustomLocation('Faculty of Law corridor'), true);
  assert.equal(isCustomLocation('Block A'), false);
  assert.equal(isCustomLocation('   '), false);
  assert.equal(isCustomLocation(undefined), false);
});

test('normalizeCustomLocation trims, collapses spaces, strips control characters and caps length', () => {
  assert.equal(normalizeCustomLocation('  Behind   Block C \n'), 'Behind Block C');
  assert.equal(normalizeCustomLocation('Gate\u0000\u0007 2'), 'Gate 2');
  assert.equal(normalizeCustomLocation('x'.repeat(300)).length, MAX_CUSTOM_LOCATION_LENGTH);
});

test('getUnlistedLocationCounts counts typed places case-insensitively and skips listed ones', () => {
  const counts = getUnlistedLocationCounts([
    item('Faculty of Law corridor'),
    item('faculty of law  corridor'),
    item('Mosque'),
    item('Block A'),
    item(''),
    item('Faculty of Law corridor'),
  ]);
  assert.deepEqual(counts, [
    { location: 'Faculty of Law corridor', count: 3 },
    { location: 'Mosque', count: 1 },
  ]);
});

test('feed filter: "other places" shows only typed places, listed filter is unchanged', () => {
  const items = [item('Block A'), item('Mosque'), item('Faculty of Law corridor')];
  const other = filterCampusItems(items, { location: OTHER_LOCATION_FILTER_VALUE });
  assert.deepEqual(other.map((i) => i.location).sort(), ['Faculty of Law corridor', 'Mosque']);
  const listed = filterCampusItems(items, { location: 'Block A' });
  assert.deepEqual(listed.map((i) => i.location), ['Block A']);
  assert.equal(filterCampusItems(items, { location: 'all' }).length, 3);
});

test('feed search finds a typed place', () => {
  const items = [item('Block A'), item('Behind the mosque')];
  const found = filterCampusItems(items, { searchTerm: 'mosque' });
  assert.deepEqual(found.map((i) => i.location), ['Behind the mosque']);
});

test('location proximity: same typed place is exact, short words never match clusters, nearby places do', () => {
  assert.equal(calculateLocationProximity('Behind Mosque', ' behind  mosque'), 1);
  assert.equal(calculateLocationProximity('hall', 'Hostel Dining Hall'), 0);
  assert.equal(calculateLocationProximity('Behind block a', 'Block B'), 0.5);
  assert.equal(calculateLocationProximity('Football Pitch', 'Tennis Court'), 0.5);
  assert.equal(calculateLocationProximity('Main Campus Gate', 'Secondary Gate & Car Park'), 0.5);
  assert.equal(calculateLocationProximity('', 'Block A'), 0);
});

const baseFields = {
  category: 'other' as const,
  title: 'Black wallet',
  locationDetails: '',
  description: 'Black leather wallet with a zip.',
  verificationQuestion: '',
};

test('report validation: listed location passes, empty location is rejected', () => {
  assert.equal(validateReportInputs({ ...baseFields, location: 'Block A' }), null);
  assert.equal(validateReportInputs({ ...baseFields, location: '' })?.heading, 'Missing campus location');
});

test('report validation: "Other place" needs a typed place of at least 2 characters', () => {
  assert.equal(validateReportInputs({ ...baseFields, location: '', locationIsOther: true })?.heading, 'Tell us where it was');
  assert.equal(validateReportInputs({ ...baseFields, location: 'a', locationIsOther: true })?.heading, 'Tell us where it was');
  assert.equal(validateReportInputs({ ...baseFields, location: '   ', locationIsOther: true })?.heading, 'Tell us where it was');
  assert.equal(validateReportInputs({ ...baseFields, location: 'Behind the mosque', locationIsOther: true }), null);
});

test('report validation: personal details typed into the place name are rejected', () => {
  const result = validateReportInputs({ ...baseFields, location: 'Call me on 08031234567', locationIsOther: true });
  assert.equal(result?.heading, 'Personal details detected');
});

test('demo items use listed campus locations so Other-places filtering is accurate', () => {
  for (const demoItem of DEMO_ITEMS) {
    assert.ok(isListedLocation(demoItem.location), `unlisted demo location: ${demoItem.location}`);
  }
});

test('campus location aliases deduplicate Block A/B/C and Victoria Falls while isolating off-campus Asokoro', () => {
  assert.equal(calculateLocationProximity('Block A', 'Niger House'), 1.0);
  assert.equal(calculateLocationProximity('Block B', 'Volta Building (Health Sciences)'), 1.0);
  assert.equal(calculateLocationProximity('Block C', 'Nile House (Admin)'), 1.0);
  assert.equal(calculateLocationProximity('Victoria Estate Hostels', 'Victoria Falls Estate'), 1.0);
  assert.equal(calculateLocationProximity('Asokoro Hostel', 'Moat Haven Estate'), 0.0);
  assert.equal(calculateLocationProximity('Asokoro Hostel', 'Zambezi Hostel'), 0.0);
  assert.equal(calculateLocationProximity('Male Hostel Block A', 'Niger House'), 0.0);
});

test('CAMPUS_LOCATIONS has zero id/value/alias collisions and valid lengths', async () => {
  const { CAMPUS_LOCATIONS, HOLDING_LOCATION_META } = await import('../src/config/locations.ts');
  const ids = new Set<string>();
  const keyToId = new Map<string, string>();
  const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

  for (const entry of CAMPUS_LOCATIONS) {
    assert.ok(!ids.has(entry.id), `duplicate id: ${entry.id}`);
    ids.add(entry.id);
    assert.ok(entry.value.length >= 2 && entry.value.length <= MAX_CUSTOM_LOCATION_LENGTH, `bad value length: ${entry.value}`);
    assert.ok(entry.label.length >= 2 && entry.label.length <= MAX_CUSTOM_LOCATION_LENGTH, `bad label length: ${entry.label}`);
    assert.ok(!entry.value.includes('4,500-Seat Multipurpose Hall'));

    for (const candidate of [entry.value, ...entry.aliases]) {
      const key = normalize(candidate);
      const existingOwner = keyToId.get(key);
      assert.ok(!existingOwner || existingOwner === entry.id, `collision on "${candidate}" between ${existingOwner} and ${entry.id}`);
      keyToId.set(key, entry.id);
    }
  }

  const offCampusGroup = NILE_LOCATION_GROUPS.find((g) => g.label === 'Off-campus residences');
  assert.ok(offCampusGroup);
  assert.ok(offCampusGroup.locations.includes('Asokoro Hostel'));

  for (const desk of ['finder_holding', 'security_main_gate', 'student_affairs_office', 'faculty_officer', 'library_desk'] as const) {
    const meta = HOLDING_LOCATION_META[desk];
    assert.ok(meta.label.length >= 4);
    assert.ok(meta.shortLabel.length >= 4);
    assert.ok(!meta.buildingHint.includes('08:00'));
    assert.ok(!meta.buildingHint.toLowerCase().includes('nile house'));
  }
});

test('feed filters support alias matching, location keyword search, refCode search, and sorting', () => {
  const olderDesk = item('Block A', {
    id: 'a-1',
    refCode: 'NF-2026-AB12',
    holdingLocation: 'security_main_gate',
    category: 'calculator',
    createdAt: '2026-12-01T10:00:00Z',
    dateLostOrFound: '2026-12-01',
  });
  const libraryItem = item('Nile Main Library', {
    id: 'l-1',
    holdingLocation: 'finder_holding',
    category: 'student_id',
    createdAt: '2026-12-02T10:00:00Z',
    dateLostOrFound: '2026-12-02',
  });
  const cafeItem = item('Bamboo Food Court', {
    id: 'c-1',
    holdingLocation: 'finder_holding',
    category: 'water_bottle',
    createdAt: '2026-12-03T10:00:00Z',
    dateLostOrFound: '2026-12-03',
  });

  // Alias filter: selecting Niger House matches legacy Block A report
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { location: 'Niger House' }).map((i) => i.id),
    ['a-1']
  );
  // Keyword search via getLocationSearchText
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { searchTerm: 'dot cafe' }).map((i) => i.id),
    ['c-1']
  );
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { searchTerm: 'karodia' }).map((i) => i.id),
    ['l-1']
  );
  // refCode search
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { searchTerm: 'nf-2026-ab12' }).map((i) => i.id),
    ['a-1']
  );
  // Sorting
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { sortBy: 'desk_first' }).map((i) => i.id),
    ['a-1', 'c-1', 'l-1']
  );
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { sortBy: 'urgent' }).map((i) => i.id),
    ['l-1', 'c-1', 'a-1']
  );
  assert.deepEqual(
    filterCampusItems([olderDesk, libraryItem, cafeItem], { sortBy: 'newest' }).map((i) => i.id),
    ['c-1', 'l-1', 'a-1']
  );
});
