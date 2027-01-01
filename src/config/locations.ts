/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Nile University of Nigeria, Abuja — Verified Campus Locations & Custody Desks
 * Campus: Plot 681, Cadastral Zone C-OO, Research & Institution Area, Jabi Airport Road Bypass, Abuja.
 *
 * Backwards compatibility rules:
 * - Never remove or rename stored `value` or `aliases` strings; existing Firestore reports store raw strings.
 * - `location` in Firestore is a free string (2..100 chars); rich metadata lives purely client-side here.
 * - `4,500-Seat Multipurpose Hall` (broke ground Oct 2026) is intentionally omitted until opened.
 * - `Red Volta Hostel`, `Blue Nile Hostel`, and `Orange Hostel` remain `legacy_unverified` until
 *   confirmed inside nests.nileuniversity.edu.ng.
 *
 * Authoritative sources (verified Dec 2026):
 * - https://icmeas.nileuniversity.edu.ng/ (University Conference Hall, Niger House)
 * - https://tours.dobiison.com/CampusVisit/NileUniversity/ (Niger/Volta/Nile/Limpopo/Congo/Ubangi,
 *   Prof. Karodia Library, Student Centre, Love Garden, Picnic Area, Moat Haven, Victoria Falls,
 *   Sports Facilities, Main Car Park, Learning City Car Park)
 * - https://honoris.net/our-institutions/nigeria/nile-university-of-nigeria/ (official faculties & hubs)
 * - https://webpac.nileuniversity.edu.ng/ (Main Library — Prof. Yusuf M. Karodia Library)
 * - https://pms.nileuniversity.edu.ng/eclinic/login.php (University Clinic)
 * - https://en.wikipedia.org/wiki/Nile_University_of_Nigeria (library, mini mart, fountain, secondary gate)
 * - https://commons.wikimedia.org/wiki/Category:Nile_University_of_Nigeria (Block A/B/C, Law Library,
 *   Engineering Workshop, Anatomy Museum, Fluid & Hydraulic Lab, Car Park A, Love Garden)
 * - https://guardian.ng/ (Medical Simulation Centre Nov 2026, FABLAB & Plastic Recycling Plant May 2026,
 *   Collective Lab, Law building, multipurpose hostel halls)
 * - https://punchng.com/ (Asokoro Clinical Hostel near Asokoro District Hospital, FABLAB, Collective Lab)
 * - https://numsa.org/documents/publications/MEDICAL%20MINDSCAPE%201.pdf (Volta block expansion, Asokoro)
 * - https://nilechristianfellowship.ng/campus-life (Lake Chad & White Nile common rooms)
 * - https://dotcafeltd.com/terms (Dot Cafe at Bamboo Food Court, Nile University Abuja)
 * - https://unimaps.com.ng/campuses/nile-abuja (Block A-F cross-check; Block F = Ubangi pending signage check)
 * - https://ng.worldorgs.com/catalog/abuja/mosque/nileuniversitymosque (Nile University Mosque)
 * - Official PDFs: Nile Welcome Booklet (Student Centre, Ubangi Env. Sci., Victoria Falls, Moat Haven,
 *   Nile Mini Marts, Asokoro residence), SPS Calendar 2025/2026 (Block A = Niger), DTS204 outline
 *   (Block E = Congo), Hostel Summer Notice (Zambezi), Handbook 2024-2028 (Campus Shuttle Bus).
 */

import type { HoldingLocation } from '../types/index.ts';

export type CampusZone =
  | 'central_academic'
  | 'academic_stem'
  | 'learning_city'
  | 'admin_services'
  | 'dining_social'
  | 'residences_on_campus'
  | 'residences_off_campus'
  | 'sports'
  | 'gates_parking';

export type LocationConfidence =
  | 'verified_official'
  | 'verified_secondary'
  | 'legacy_unverified';

export interface CampusLocationEntry {
  /** Stable internal slug used to deduplicate aliases in matching & filters. */
  readonly id: string;
  /** Exact canonical string stored on reports (2..100 chars, Firestore-safe). */
  readonly value: string;
  /** Rich label shown in dropdowns (e.g. "Niger House (Block A — Conference Hall)"). */
  readonly label: string;
  /** Group heading label for <optgroup>. */
  readonly group: string;
  /** Proximity cluster keys replacing fragmented CAMPUS_CLUSTERS duplication. */
  readonly clusters: readonly CampusZone[];
  /** Optional official block letter (A-F). */
  readonly blockCode?: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  /** Legacy or alternate stored strings mapped to this exact physical building (proximity = 1.0). */
  readonly aliases: readonly string[];
  /** Extra search terms matched in feed keyword search (never stored in Firestore). */
  readonly keywords?: readonly string[];
  /** True for off-campus sites (e.g. Asokoro Hostel) so they never cluster with Jabi campus. */
  readonly offCampus?: boolean;
  /** Source confidence tier. */
  readonly confidence: LocationConfidence;
  /** If true, omit from dropdown picker while continuing to resolve legacy Firestore reports. */
  readonly hideFromPicker?: boolean;
}

export interface HoldingLocationMeta {
  readonly id: HoldingLocation;
  readonly label: string;
  readonly shortLabel: string;
  readonly buildingHint: string;
}

/** Single source of truth for all 5 custody desk enums (neutral copy without unverified room/hours). */
export const HOLDING_LOCATION_META: Record<HoldingLocation, HoldingLocationMeta> = {
  finder_holding: {
    id: 'finder_holding',
    label: 'With Finder',
    shortLabel: 'With Finder',
    buildingHint: 'Meet in a well-lit public campus spot during daytime.',
  },
  security_main_gate: {
    id: 'security_main_gate',
    label: 'Main Gate Security Post',
    shortLabel: 'Main Gate',
    buildingHint: 'Main Campus Gate security post (Jabi).',
  },
  student_affairs_office: {
    id: 'student_affairs_office',
    label: 'Student Affairs Office',
    shortLabel: 'Student Affairs',
    buildingHint: 'Confirm current office room and desk hours before visiting.',
  },
  faculty_officer: {
    id: 'faculty_officer',
    label: 'Faculty Officer Desk',
    shortLabel: 'Faculty Officer',
    buildingHint: 'Administrative office for the relevant faculty (Jabi).',
  },
  library_desk: {
    id: 'library_desk',
    label: 'Prof. Yusuf M. Karodia Library Desk',
    shortLabel: 'Main Library',
    buildingHint: 'Main Library front desk (Jabi).',
  },
};

const GROUP_ACADEMIC = 'Lecture halls & academic buildings';
const GROUP_LIBRARY_SERVICES = 'Library, admin & services';
const GROUP_DINING_WORSHIP = 'Dining, landmarks & worship';
const GROUP_HOSTELS_ON = 'Hostels & residences (On-campus)';
const GROUP_HOSTELS_OFF = 'Off-campus residences';
const GROUP_SPORTS = 'Sports & recreation';
const GROUP_GATES = 'Gates, parking & transit';

export const CAMPUS_LOCATIONS: readonly CampusLocationEntry[] = [
  // Academic & Labs
  {
    id: 'congo_house',
    value: 'Congo House (Engineering & Computing)',
    label: 'Congo House (Block E — Engineering & Computing)',
    group: GROUP_ACADEMIC,
    blockCode: 'E',
    clusters: ['learning_city', 'academic_stem'],
    aliases: ['Congo House', 'Block E'],
    keywords: ['engineering', 'computing', 'software', 'cyber', 'data science', 'computer science'],
    confidence: 'verified_official',
  },
  {
    id: 'volta_building',
    value: 'Volta Building (Health Sciences)',
    label: 'Volta Building (Block B — Health Sciences & Med Sim)',
    group: GROUP_ACADEMIC,
    blockCode: 'B',
    clusters: ['central_academic', 'academic_stem'],
    aliases: ['Block B', 'Volta Academic Building', 'Volta Block', 'Volta Building'],
    keywords: ['health sciences', 'allied health', 'medicine', 'medical', 'simulation'],
    confidence: 'verified_official',
  },
  {
    id: 'medical_sim_centre',
    value: 'Medical Simulation Centre (Volta Block)',
    label: 'Medical Simulation Centre (Volta Block)',
    group: GROUP_ACADEMIC,
    clusters: ['central_academic', 'academic_stem'],
    aliases: ['Medical Simulation Center'],
    keywords: ['med sim', 'college of health sciences', 'clinical simulation', 'volta'],
    confidence: 'verified_official',
  },
  {
    id: 'anatomy_museum',
    value: 'Anatomy Museum',
    label: 'Anatomy Museum',
    group: GROUP_ACADEMIC,
    clusters: ['central_academic', 'academic_stem'],
    aliases: [],
    keywords: ['human anatomy', 'health sciences', 'medicine'],
    confidence: 'verified_secondary',
  },
  {
    id: 'limpopo_bay',
    value: 'Limpopo Bay (Law & Postgrad)',
    label: 'Limpopo Bay (Block D — Law & Postgrad)',
    group: GROUP_ACADEMIC,
    blockCode: 'D',
    clusters: ['learning_city', 'admin_services'],
    aliases: ['Limpopo Bay (Faculty of Law & Postgraduate Studies)', 'Limpopo Building', 'Limpopo Bay', 'Block D'],
    keywords: ['faculty of law', 'postgraduate', 'sps', 'moot court'],
    confidence: 'verified_official',
  },
  {
    id: 'niger_house',
    value: 'Niger House',
    label: 'Niger House (Block A — Conference Hall)',
    group: GROUP_ACADEMIC,
    blockCode: 'A',
    clusters: ['central_academic', 'admin_services'],
    aliases: ['Block A', 'Niger House (Faculty of Arts & Social Sciences)', 'Niger Building'],
    keywords: ['conference hall', 'arts', 'social sciences', 'management'],
    confidence: 'verified_official',
  },
  {
    id: 'university_conference_hall',
    value: 'University Conference Hall (Niger House)',
    label: 'University Conference Hall (Niger House)',
    group: GROUP_ACADEMIC,
    clusters: ['central_academic', 'admin_services'],
    aliases: ['Conference Hall Niger House', 'Conference Hall'],
    keywords: ['niger building', 'block a', 'auditorium', 'fellowship'],
    confidence: 'verified_official',
  },
  {
    id: 'ubangi_house',
    value: 'Ubangi House (STEM Labs)',
    label: 'Ubangi House (Block F — STEM Labs & Env. Sciences)',
    group: GROUP_ACADEMIC,
    blockCode: 'F',
    clusters: ['learning_city', 'academic_stem'],
    aliases: ['Ubangi House (STEM Laboratories & Environmental Sciences)', 'Ubangi House', 'Block F'],
    keywords: ['environmental sciences', 'architecture', 'chemistry', 'physics', 'biology', 'stem'],
    confidence: 'verified_official',
  },
  {
    id: 'engineering_workshop',
    value: 'Engineering Workshop',
    label: 'Engineering Workshop',
    group: GROUP_ACADEMIC,
    clusters: ['academic_stem'],
    aliases: [],
    keywords: ['mechanical', 'electrical', 'workshop', 'lab'],
    confidence: 'verified_secondary',
  },
  {
    id: 'fluid_hydraulic_lab',
    value: 'Fluid & Hydraulic Lab',
    label: 'Fluid & Hydraulic Lab',
    group: GROUP_ACADEMIC,
    clusters: ['academic_stem'],
    aliases: ['Fluid Hydraulic Lab'],
    keywords: ['civil', 'engineering', 'hydraulics', 'lab'],
    confidence: 'verified_secondary',
  },
  {
    id: 'fablab',
    value: 'FABLAB (Fabrication Lab)',
    label: 'FABLAB (Fabrication Lab)',
    group: GROUP_ACADEMIC,
    clusters: ['learning_city', 'academic_stem'],
    aliases: ['FABLAB', 'Fabrication Laboratory'],
    keywords: ['3d printing', 'prototyping', 'french embassy', 'innovation'],
    confidence: 'verified_official',
  },
  {
    id: 'plastic_recycling_plant',
    value: 'Plastic Recycling Plant',
    label: 'Plastic Recycling Plant',
    group: GROUP_ACADEMIC,
    clusters: ['learning_city', 'academic_stem'],
    aliases: [],
    keywords: ['recycling', 'sustainability', 'fef'],
    confidence: 'verified_official',
  },
  {
    id: 'law_library',
    value: 'Law Library (Faculty of Law)',
    label: 'Law Library (Faculty of Law)',
    group: GROUP_ACADEMIC,
    clusters: ['learning_city', 'admin_services'],
    aliases: ['Faculty of Law Library'],
    keywords: ['law', 'limpopo', 'library'],
    confidence: 'verified_secondary',
  },

  // Library, Admin & Services
  {
    id: 'nile_house',
    value: 'Nile House (Admin)',
    label: 'Nile House / Senate Bldg (Block C — Admin & ICT)',
    group: GROUP_LIBRARY_SERVICES,
    blockCode: 'C',
    clusters: ['central_academic', 'admin_services'],
    aliases: ['Block C', 'Nile House (Administration & Security Office)', 'Senate Building', 'Nile House'],
    keywords: ['registrar', 'vc', 'bursary', 'ict office', 'administration', 'senate'],
    confidence: 'verified_official',
  },
  {
    id: 'nile_main_library',
    value: 'Nile Main Library',
    label: 'Prof. Yusuf M. Karodia Library (Main Library)',
    group: GROUP_LIBRARY_SERVICES,
    clusters: ['central_academic', 'admin_services'],
    aliases: ['Prof. Yusuf M. Karodia Library', 'Professor Yusuf M. Karodia Library', 'Prof. Karodia Library', 'Karodia Library'],
    keywords: ['reading room', 'books', 'e-library', 'karodia', 'main library'],
    confidence: 'verified_official',
  },
  {
    id: 'library_ict_centre',
    value: 'Library ICT Centre',
    label: 'Library E-Library / ICT Centre',
    group: GROUP_LIBRARY_SERVICES,
    clusters: ['central_academic', 'admin_services'],
    aliases: ['E-Library'],
    keywords: ['computers', 'cbt', 'internet', 'karodia'],
    confidence: 'verified_secondary',
  },
  {
    id: 'university_clinic',
    value: 'University Clinic',
    label: 'University Clinic',
    group: GROUP_LIBRARY_SERVICES,
    clusters: ['admin_services'],
    aliases: ['Nile University Clinic', 'eClinic'],
    keywords: ['health', 'medical', 'doctor', 'hospital'],
    confidence: 'verified_official',
  },
  {
    id: 'student_centre',
    value: 'Student Centre',
    label: 'Student Centre (Student Services & Counselling)',
    group: GROUP_LIBRARY_SERVICES,
    clusters: ['admin_services', 'dining_social'],
    aliases: ['Nile Student Centre', 'Student Center'],
    keywords: ['student services', 'career services', 'counselling', 'alumni', 'clubs'],
    confidence: 'verified_official',
  },
  {
    id: 'collective_lab',
    value: 'Collective Lab (Innovation Hub)',
    label: 'Collective Lab (Innovation Hub)',
    group: GROUP_LIBRARY_SERVICES,
    clusters: ['admin_services'],
    aliases: ['Collective Lab'],
    keywords: ['entrepreneurship', 'startup', 'student services', 'student centre'],
    confidence: 'verified_official',
  },

  // Dining, Landmarks & Worship
  {
    id: 'bamboo_food_court',
    value: 'Bamboo Food Court',
    label: 'Bamboo Food Court (incl. Dot Cafe)',
    group: GROUP_DINING_WORSHIP,
    clusters: ['dining_social', 'central_academic'],
    aliases: ['Dot Cafe', 'Dot Café'],
    keywords: ['dot cafe', 'food court', 'coffee', 'restaurant', 'lunch'],
    confidence: 'verified_secondary',
  },
  {
    id: 'central_cafeteria',
    value: 'Central Cafeteria',
    label: 'Central Cafeteria',
    group: GROUP_DINING_WORSHIP,
    clusters: ['dining_social', 'residences_on_campus'],
    aliases: ['Cafeteria'],
    keywords: ['food', 'dining', 'kitchen', 'lunch'],
    confidence: 'verified_secondary',
  },
  {
    id: 'food_vendors',
    value: 'Food Vendors / Canteens',
    label: 'Food Vendors / Canteens',
    group: GROUP_DINING_WORSHIP,
    clusters: ['dining_social'],
    aliases: ['Canteens'],
    keywords: ['snacks', 'bukka', 'food court'],
    confidence: 'verified_secondary',
  },
  {
    id: 'mini_marts',
    value: 'Mini Marts',
    label: 'Nile Mini Marts',
    group: GROUP_DINING_WORSHIP,
    clusters: ['central_academic', 'dining_social'],
    aliases: ['Nile Mini Marts', 'Mini Mart'],
    keywords: ['shop', 'supermarket', 'water', 'provision'],
    confidence: 'verified_official',
  },
  {
    id: 'fountain_ab',
    value: 'Fountain (near Block A & B)',
    label: 'Fountain (near Block A & B)',
    group: GROUP_DINING_WORSHIP,
    clusters: ['central_academic', 'dining_social'],
    aliases: ['Fountain'],
    keywords: ['niger', 'volta', 'water fountain'],
    confidence: 'verified_secondary',
  },
  {
    id: 'picnic_love_garden',
    value: 'Picnic Arena & Love Garden',
    label: 'Picnic Area & Love Garden',
    group: GROUP_DINING_WORSHIP,
    clusters: ['dining_social'],
    aliases: ['Picnic Area & Love Garden', 'Love Garden', 'Picnic Area'],
    keywords: ['garden', 'benches', 'hangout', 'lawn'],
    confidence: 'verified_official',
  },
  {
    id: 'nile_mosque',
    value: 'Nile University Mosque',
    label: 'Nile University Mosque',
    group: GROUP_DINING_WORSHIP,
    clusters: ['admin_services'],
    aliases: ['Campus Mosque'],
    keywords: ['mosque', 'prayer', 'jummah', 'ablution', 'masjid'],
    confidence: 'verified_secondary',
  },

  // On-campus Hostels & Residences (Jabi)
  {
    id: 'moat_haven_estate',
    value: 'Moat Haven Estate',
    label: 'Moat Haven Estate (Male Hostels)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: ['Moat Haven', 'Moat Heaven'],
    keywords: ['male hostel', 'residence', 'hall'],
    confidence: 'verified_official',
  },
  {
    id: 'victoria_falls_estate',
    value: 'Victoria Estate Hostels',
    label: 'Victoria Falls Estate Hostels (Female)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: ['Victoria Falls Estate', 'Victoria Falls', 'Victoria Falls Estate Hostels'],
    keywords: ['female hostel', 'girls hostel', 'residence'],
    confidence: 'verified_official',
  },
  {
    id: 'zambezi_hostel',
    value: 'Zambezi Hostel',
    label: 'Zambezi Hostel (Male)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['male hostel', 'hostel office b', 'admin office'],
    confidence: 'verified_official',
  },
  {
    id: 'lake_chad_hostel',
    value: 'Lake Chad Hostel',
    label: 'Lake Chad Hostel (Male)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['male hostel', 'common room'],
    confidence: 'verified_secondary',
  },
  {
    id: 'white_nile_hostel',
    value: 'White Nile Hostel (Female)',
    label: 'White Nile Hostel (Female)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: ['White Nile Hostel'],
    keywords: ['female hostel', 'girls hostel', 'common room'],
    confidence: 'verified_secondary',
  },
  {
    id: 'red_volta_hostel',
    value: 'Red Volta Hostel',
    label: 'Red Volta Hostel (Legacy)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['hostel'],
    confidence: 'legacy_unverified',
  },
  {
    id: 'blue_nile_hostel',
    value: 'Blue Nile Hostel',
    label: 'Blue Nile Hostel (Legacy)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['hostel'],
    confidence: 'legacy_unverified',
  },
  {
    id: 'orange_hostel',
    value: 'Orange Hostel',
    label: 'Orange Hostel (Legacy)',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['hostel'],
    confidence: 'legacy_unverified',
  },
  {
    id: 'male_hostel_hall',
    value: 'Male Hostel Multipurpose Hall',
    label: 'Male Hostel Multipurpose Hall',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['boys hostel', 'hall'],
    confidence: 'verified_official',
  },
  {
    id: 'female_hostel_hall',
    value: 'Female Hostel Multipurpose Hall',
    label: 'Female Hostel Multipurpose Hall',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: [],
    keywords: ['girls hostel', 'hall'],
    confidence: 'verified_official',
  },
  {
    id: 'hostel_dining_hall',
    value: 'Hostel Dining Hall',
    label: 'Hostel Dining Hall',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus', 'dining_social'],
    aliases: ['Multipurpose Dining Hall'],
    keywords: ['food', 'hostel', 'dining'],
    confidence: 'verified_official',
  },
  {
    id: 'hostel_study_common',
    value: 'Hostel Study & Common Room',
    label: 'Hostel Study & Common Room',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus'],
    aliases: ['Hostel Common Room', 'Hostel Study Room'],
    keywords: ['study', 'common room', 'reading'],
    confidence: 'verified_official',
  },
  {
    id: 'hostel_gym_game',
    value: 'Hostel Gym & Game Room',
    label: 'Hostel Gym & Game Room',
    group: GROUP_HOSTELS_ON,
    clusters: ['residences_on_campus', 'sports'],
    aliases: ['Hostel Gym', 'Game Room'],
    keywords: ['fitness', 'games', 'laundry'],
    confidence: 'verified_official',
  },

  // Off-campus Residences (NEVER clustered with Jabi campus)
  {
    id: 'asokoro_hostel',
    value: 'Asokoro Hostel',
    label: 'Asokoro Clinical Hostel (Off-Campus, near Asokoro Hospital)',
    group: GROUP_HOSTELS_OFF,
    clusters: ['residences_off_campus'],
    aliases: ['Asokoro Clinical Hostel', 'Prof. Dilli Dogo House', 'Asokoro District Students Residence'],
    keywords: ['asokoro', 'clinical', 'hospital', 'medicine', 'off campus'],
    offCampus: true,
    confidence: 'verified_official',
  },

  // Sports & Recreation
  {
    id: 'sports_complex',
    value: 'Sports Complex',
    label: 'Sports Complex',
    group: GROUP_SPORTS,
    clusters: ['sports', 'residences_on_campus'],
    aliases: ['Sports Facilities'],
    keywords: ['gym', 'field', 'recreation', 'table tennis'],
    confidence: 'verified_official',
  },
  {
    id: 'football_pitch',
    value: 'Football Pitch',
    label: 'Football Pitch',
    group: GROUP_SPORTS,
    clusters: ['sports'],
    aliases: [],
    keywords: ['soccer', '5-a-side', 'field'],
    confidence: 'verified_secondary',
  },
  {
    id: 'basketball_court',
    value: 'Basketball Court',
    label: 'Basketball Court',
    group: GROUP_SPORTS,
    clusters: ['sports'],
    aliases: [],
    keywords: ['court', 'bball'],
    confidence: 'verified_secondary',
  },
  {
    id: 'volleyball_court',
    value: 'Volleyball Court',
    label: 'Volleyball Court',
    group: GROUP_SPORTS,
    clusters: ['sports'],
    aliases: [],
    keywords: ['court'],
    confidence: 'verified_secondary',
  },
  {
    id: 'tennis_court',
    value: 'Tennis Court',
    label: 'Tennis Court',
    group: GROUP_SPORTS,
    clusters: ['sports'],
    aliases: [],
    keywords: ['court', 'table tennis'],
    confidence: 'verified_secondary',
  },

  // Gates, Parking & Transit
  {
    id: 'main_campus_gate',
    value: 'Main Campus Gate',
    label: 'Main Campus Gate (Security Post)',
    group: GROUP_GATES,
    clusters: ['gates_parking'],
    aliases: ['Main Gate', 'School Gate'],
    keywords: ['security post', 'entrance', 'jabi', 'airport road'],
    confidence: 'verified_secondary',
  },
  {
    id: 'secondary_gate_car_park',
    value: 'Secondary Gate & Car Park',
    label: 'Secondary Gate & Car Park',
    group: GROUP_GATES,
    clusters: ['gates_parking'],
    aliases: ['Secondary Gate', 'Second Gate'],
    keywords: ['security post', 'back gate', 'parking'],
    confidence: 'verified_secondary',
  },
  {
    id: 'main_car_park',
    value: 'Main Car Park (Car Park A)',
    label: 'Main Car Park (Car Park A)',
    group: GROUP_GATES,
    clusters: ['gates_parking', 'admin_services'],
    aliases: ['Car Park A', 'Main Car Park', "Visitor's Car Park"],
    keywords: ['parking', 'visitors'],
    confidence: 'verified_official',
  },
  {
    id: 'learning_city_car_park',
    value: 'Learning City Car Park',
    label: 'Learning City Car Park',
    group: GROUP_GATES,
    clusters: ['gates_parking', 'learning_city'],
    aliases: [],
    keywords: ['parking', 'congo', 'limpopo', 'ubangi'],
    confidence: 'verified_official',
  },
  {
    id: 'campus_shuttle_stop',
    value: 'Campus Shuttle Stop',
    label: 'Campus Shuttle Stop / Bus',
    group: GROUP_GATES,
    clusters: ['gates_parking'],
    aliases: ['Shuttle Bus', 'Shuttle Stop'],
    keywords: ['bus', 'transport', 'hostel shuttle'],
    confidence: 'verified_official',
  },
];

/** Alias for backwards compatibility with PROJECT.md interface naming. */
export const CAMPUS_LOCATION_ENTRIES = CAMPUS_LOCATIONS;

export interface NileLocationGroup {
  readonly label: string;
  readonly locations: readonly string[];
  readonly entries: readonly CampusLocationEntry[];
}

const GROUP_ORDER: readonly string[] = [
  GROUP_ACADEMIC,
  GROUP_LIBRARY_SERVICES,
  GROUP_DINING_WORSHIP,
  GROUP_HOSTELS_ON,
  GROUP_HOSTELS_OFF,
  GROUP_SPORTS,
  GROUP_GATES,
];

/** Dropdown groups containing picker-visible entries in authoritative order. */
export const NILE_LOCATION_GROUPS: readonly NileLocationGroup[] = GROUP_ORDER
  .map((label) => {
    const entries = CAMPUS_LOCATIONS.filter((e) => e.group === label && !e.hideFromPicker);
    return {
      label,
      entries,
      locations: entries.map((e) => e.value),
    };
  })
  .filter((g) => g.entries.length > 0);

/** Flat list of every picker-visible canonical value string, in dropdown order. */
export const NILE_CAMPUS_LOCATIONS: readonly string[] = NILE_LOCATION_GROUPS.flatMap((group) => group.locations);

export const NILE_LOCATIONS = NILE_CAMPUS_LOCATIONS;

/** Dropdown value for "Other place". It is a UI sentinel and is never stored on a report. */
export const OTHER_LOCATION_VALUE = '__other_location__';
export const OTHER_LOCATION_LABEL = 'Other place (not on this list)';

/** Filter value that matches reports whose place was typed in by the reporter. */
export const OTHER_LOCATION_FILTER_VALUE = '__other_places__';

export const MIN_CUSTOM_LOCATION_LENGTH = 2;
/** Must match the Firestore rule: location.size() <= 100. */
export const MAX_CUSTOM_LOCATION_LENGTH = 100;

function normalizeKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

const ENTRY_BY_KEY: ReadonlyMap<string, CampusLocationEntry> = (() => {
  const map = new Map<string, CampusLocationEntry>();
  for (const entry of CAMPUS_LOCATIONS) {
    map.set(normalizeKey(entry.value), entry);
    map.set(normalizeKey(entry.label), entry);
    for (const alias of entry.aliases) {
      map.set(normalizeKey(alias), entry);
    }
  }
  return map;
})();

const ACADEMIC_BLOCK_ALIAS_RE = /^block [a-f]$/;
const HOSTEL_CONTEXT_RE = /\bhostel\b/i;

/**
 * Resolves a stored location string (canonical value, rich label, or legacy alias)
 * to its structured `CampusLocationEntry`. Returns `undefined` for custom free-text places.
 */
export function resolveLocationEntry(value: string | undefined | null): CampusLocationEntry | undefined {
  if (!value) return undefined;
  const key = normalizeKey(value);
  if (!key) return undefined;
  return ENTRY_BY_KEY.get(key);
}

/**
 * Best-effort cluster resolution for proximity matching (handles canonical strings,
 * legacy aliases, and free-text descriptions like "Behind block a" while preventing
 * "Male Hostel Block A" from matching academic Block A / Niger House).
 */
export function getLocationClusterIds(value: string | undefined | null): readonly CampusZone[] {
  if (!value) return [];
  const exact = resolveLocationEntry(value);
  if (exact) {
    return exact.offCampus ? [] : exact.clusters;
  }
  const norm = normalizeKey(value);
  if (!norm) return [];

  const isHostelMention = HOSTEL_CONTEXT_RE.test(norm);
  const MIN_PARTIAL_MATCH_LENGTH = 8;
  const zones = new Set<CampusZone>();

  for (const entry of CAMPUS_LOCATIONS) {
    if (entry.offCampus) continue;
    const candidates = [entry.value, ...entry.aliases];
    const matched = candidates.some((cand) => {
      const c = normalizeKey(cand);
      if (!c) return false;
      if (isHostelMention && ACADEMIC_BLOCK_ALIAS_RE.test(c)) return false;
      if (c === norm) return true;
      if (norm.includes(c) && (c.length >= 6 || !ACADEMIC_BLOCK_ALIAS_RE.test(c) || !isHostelMention)) {
        // Guard against matching tiny generic tokens inside unrelated strings.
        return c.length >= 6;
      }
      if (norm.length >= MIN_PARTIAL_MATCH_LENGTH && c.includes(norm)) return true;
      return false;
    });
    if (matched) {
      for (const z of entry.clusters) zones.add(z);
    }
  }

  return [...zones];
}

/** Builds lowercase searchable text covering canonical value, label, aliases, and keywords. */
export function getLocationSearchText(value: string | undefined | null): string {
  if (!value) return '';
  const entry = resolveLocationEntry(value);
  if (!entry) return value.toLowerCase();
  return [
    value,
    entry.value,
    entry.label,
    ...(entry.blockCode ? [`block ${entry.blockCode}`] : []),
    ...entry.aliases,
    ...(entry.keywords ?? []),
  ]
    .join(' ')
    .toLowerCase();
}

export function isListedLocation(value: string | undefined | null): boolean {
  return Boolean(resolveLocationEntry(value));
}

/** True when a report's place was typed by the reporter instead of picked from the list or a known alias. */
export function isCustomLocation(value: string | undefined | null): boolean {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 && !isListedLocation(trimmed);
}

/** Trims, strips control characters, collapses spaces and caps the length. */
export function normalizeCustomLocation(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CUSTOM_LOCATION_LENGTH);
}

export interface UnlistedLocationCount {
  readonly location: string;
  readonly count: number;
}

/**
 * Counts places typed under "Other place", grouped case-insensitively.
 * Admins use this to decide which places to add to the dropdown next.
 */
export function getUnlistedLocationCounts(items: ReadonlyArray<{ location?: string }>): UnlistedLocationCount[] {
  const counts = new Map<string, { location: string; count: number }>();
  for (const item of items) {
    const cleaned = normalizeCustomLocation(item.location ?? '');
    if (!isCustomLocation(cleaned)) continue;
    const key = cleaned.toLowerCase();
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { location: cleaned, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.location.localeCompare(b.location));
}

export type NileCampusLocation = string;
