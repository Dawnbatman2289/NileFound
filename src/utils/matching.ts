/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NileFound Rule-Based Proximity Matching Algorithm
 * Implementation of the official engineering design specification:
 * 
 * S(q, d) = w_c * C(q, d) + w_l * L(q, d) + w_t * T(q, d) + w_k * K(q, d)
 * 
 * Weights:
 * w_c = 0.35 (Category match)
 * w_l = 0.30 (Campus Location / Cluster match)
 * w_t = 0.20 (Temporal Exponential Decay: e^(-lambda * delta_t), lambda = 0.2)
 * w_k = 0.15 (Jaccard token similarity over title + description: |Q ∩ D| / |Q ∪ D|)
 * 
 * Thresholds:
 * S >= 0.60 (60%) -> Suggested Match Link
 * S >= 0.85 (85%) -> Duplicate Post Flag Warning
 */

import { CampusItem, ItemCategory, ItemType, MatchScoreResult } from '../types/index.ts';
import { getLocationClusterIds, resolveLocationEntry } from '../config/locations.ts';

/**
 * Tokenizes text into normalized lowercase words, stripping punctuation and stopwords.
 */
export function extractKeywords(text: string): string[] {
  const stopwords = new Set([
    'a', 'an', 'the', 'and', 'or', 'in', 'on', 'at', 'with', 'my', 'i', 'lost', 'found',
    'near', 'inside', 'around', 'of', 'for', 'to', 'from', 'it', 'was', 'is', 'by', 'has', 'have',
    // Domain-specific campus stopwords suggested by Ayomide
    'please', 'pls', 'contact', 'campus', 'help', 'nile', 'anyone', 'item', 'someone', 'whatsapp'
  ]);

  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopwords.has(word));
}

/**
 * Jaccard Similarity: |Q ∩ D| / |Q ∪ D|
 * K(q, d) in [0, 1]
 */
export function calculateJaccardSimilarity(textA: string, textB: string): number {
  const setA = new Set(extractKeywords(textA));
  const setB = new Set(extractKeywords(textB));

  if (setA.size === 0 && setB.size === 0) return 0;

  let intersectionCount = 0;
  for (const item of setA) {
    if (setB.has(item)) {
      intersectionCount++;
    }
  }

  const unionCount = new Set([...setA, ...setB]).size;
  return unionCount === 0 ? 0 : intersectionCount / unionCount;
}

/**
 * Temporal Proximity Decay: T(q, d) = e^(-lambda * delta_t), lambda = 0.2
 * delta_t = |date_q - date_d| in days
 */
export function calculateTemporalDecay(dateLostStr: string, dateFoundStr: string, lambda = 0.2): number {
  const timeA = new Date(dateLostStr).getTime();
  const timeB = new Date(dateFoundStr).getTime();

  if (isNaN(timeA) || isNaN(timeB)) return 0.5;

  const deltaDays = Math.abs(timeA - timeB) / (1000 * 60 * 60 * 24);
  return Math.exp(-lambda * deltaDays);
}

/**
 * Campus Location Proximity: L(q, d)
 * 1.0 if exact location string match OR same canonical campus location via alias table
 * 0.5 if in the same on-campus cluster (off-campus sites like Asokoro Hostel never cluster with Jabi)
 * 0.0 otherwise
 */
export function calculateLocationProximity(locA: string, locB: string): number {
  const normA = locA.trim().replace(/\s+/g, ' ').toLowerCase();
  const normB = locB.trim().replace(/\s+/g, ' ').toLowerCase();

  if (!normA || !normB) return 0.0;
  if (normA === normB) return 1.0;

  const entryA = resolveLocationEntry(locA);
  const entryB = resolveLocationEntry(locB);
  if (entryA && entryB && entryA.id === entryB.id) return 1.0;

  const clustersA = getLocationClusterIds(locA);
  if (clustersA.length === 0) return 0.0;
  const clusterSetA = new Set(clustersA);
  const clustersB = getLocationClusterIds(locB);
  return clustersB.some((zone) => clusterSetA.has(zone)) ? 0.5 : 0.0;
}

/**
 * Computes overall composite proximity score S(q, d) in [0, 1] (0 - 100%)
 */
export function calculateMatchScore(lostItem: CampusItem, foundItem: CampusItem): MatchScoreResult {
  const reasons: string[] = [];

  // 1. Category Match (w_c = 0.35)
  const categoryScore = lostItem.category === foundItem.category ? 1.0 : 0.0;
  if (categoryScore === 1.0) {
    reasons.push(`Matching category: ${lostItem.category.replace(/_/g, ' ')}`);
  }

  // 2. Campus Location Match (w_l = 0.30)
  const locationScore = calculateLocationProximity(lostItem.location, foundItem.location);
  if (locationScore === 1.0) {
    reasons.push(`Exact location match: ${lostItem.location}`);
  } else if (locationScore === 0.5) {
    reasons.push('Adjacent campus cluster area');
  }

  // 3. Temporal Decay (w_t = 0.20)
  const temporalScore = calculateTemporalDecay(lostItem.dateLostOrFound, foundItem.dateLostOrFound, 0.2);
  if (temporalScore >= 0.70) {
    reasons.push('High temporal proximity (within 1-2 days)');
  } else if (temporalScore >= 0.35) {
    reasons.push('Moderate temporal proximity (within ~5 days)');
  }

  // 4. Jaccard Keyword Similarity (w_k = 0.15) — includes brand/color when supplied
  const fullTextLost = `${lostItem.title} ${lostItem.brand ?? ''} ${lostItem.color ?? ''} ${lostItem.description}`;
  const fullTextFound = `${foundItem.title} ${foundItem.brand ?? ''} ${foundItem.color ?? ''} ${foundItem.description}`;
  const jaccardScore = calculateJaccardSimilarity(fullTextLost, fullTextFound);
  if (jaccardScore >= 0.25) {
    reasons.push(`Strong textual similarity (Jaccard: ${(jaccardScore * 100).toFixed(0)}%)`);
  }

  // Composite Weighted Sum: S(q, d)
  const rawScore = (
    0.35 * categoryScore +
    0.30 * locationScore +
    0.20 * temporalScore +
    0.15 * jaccardScore
  );

  const normalizedPercentage = Math.round(Math.min(1.0, Math.max(0.0, rawScore)) * 100);
  const isLikelyMatch = normalizedPercentage >= 60; // Specification threshold: >= 0.60
  const isDuplicateCandidate = normalizedPercentage >= 85; // Edge case threshold: >= 0.85

  if (isDuplicateCandidate) {
    reasons.push('Possible duplicate: high correlation across location, category and timeframe');
  }

  return {
    score: normalizedPercentage,
    reasons,
    isLikelyMatch,
    isDuplicateCandidate,
  };
}

export const MATCH_LOOKBACK_DAYS = 30;

/**
 * Restricts fuzzy matching scope to items logged within the past 30 days
 * to prevent main-thread UI lag on low-power devices.
 */
export function isWithinMatchingWindow(
  item: CampusItem,
  nowMs = Date.now(),
  lookbackDays = MATCH_LOOKBACK_DAYS
): boolean {
  const timestamp = new Date(item.createdAt || item.dateLostOrFound).getTime();
  if (Number.isNaN(timestamp)) return false;
  const maxAgeMs = lookbackDays * 24 * 60 * 60 * 1000;
  return nowMs - timestamp <= maxAgeMs;
}

export interface RankedItemMatch {
  item: CampusItem;
  result: MatchScoreResult;
}

export interface LiveMatchDraft {
  id?: string;
  type: ItemType;
  category: ItemCategory | '';
  title?: string;
  description?: string;
  location?: string;
  brand?: string;
  color?: string;
  dateLostOrFound?: string;
}

function draftToTemporaryItem(draft: LiveMatchDraft, nowMs: number): CampusItem {
  const isoNow = new Date(nowMs).toISOString();
  return {
    id: draft.id ?? '__draft__',
    type: draft.type,
    category: (draft.category || 'other') as ItemCategory,
    title: draft.title ?? '',
    description: draft.description ?? '',
    location: draft.location ?? '',
    brand: draft.brand,
    color: draft.color,
    dateLostOrFound: draft.dateLostOrFound || isoNow.slice(0, 10),
    status: 'open',
    holdingLocation: 'finder_holding',
    createdAt: isoNow,
  };
}

export function findMatchingItems(
  targetItem: CampusItem,
  candidates: CampusItem[],
  options: { nowMs?: number; limit?: number } = {}
): RankedItemMatch[] {
  const nowMs = options.nowMs ?? Date.now();
  const maxResults = options.limit ?? 3;
  const oppositeType = targetItem.type === 'found' ? 'lost' : 'found';

  return candidates
    .filter(
      (candidate) =>
        candidate.id !== targetItem.id &&
        candidate.type === oppositeType &&
        candidate.status === 'open' &&
        isWithinMatchingWindow(candidate, nowMs, MATCH_LOOKBACK_DAYS)
    )
    .map((candidate) => ({
      item: candidate,
      result: calculateMatchScore(
        targetItem.type === 'lost' ? targetItem : candidate,
        targetItem.type === 'found' ? targetItem : candidate
      ),
    }))
    .filter(({ result }) => result.isLikelyMatch)
    .sort((a, b) => b.result.score - a.result.score)
    .slice(0, maxResults);
}

/**
 * Surfaces live opposite-type matches while a student or officer fills out a report/intake form.
 */
export function findLiveMatches(
  draft: LiveMatchDraft,
  candidates: CampusItem[],
  max = 3,
  nowMs = Date.now()
): RankedItemMatch[] {
  if (!draft.category && !(draft.title?.trim())) return [];
  const temp = draftToTemporaryItem(draft, nowMs);
  return findMatchingItems(temp, candidates, { nowMs, limit: max });
}

/**
 * Surfaces likely same-type duplicate notices (`isDuplicateCandidate`, score >= 85) during drafting.
 */
export function findDuplicateCandidates(
  draft: LiveMatchDraft,
  candidates: CampusItem[],
  max = 2,
  nowMs = Date.now()
): RankedItemMatch[] {
  if (!draft.category || !draft.location?.trim()) return [];
  const temp = draftToTemporaryItem(draft, nowMs);

  return candidates
    .filter(
      (candidate) =>
        candidate.id !== temp.id &&
        candidate.type === temp.type &&
        (candidate.status === 'open' || candidate.status === 'claim_requested') &&
        isWithinMatchingWindow(candidate, nowMs, MATCH_LOOKBACK_DAYS)
    )
    .map((candidate) => ({
      item: candidate,
      result: calculateMatchScore(temp, candidate),
    }))
    .filter(({ result }) => result.isDuplicateCandidate)
    .sort((a, b) => b.result.score - a.result.score)
    .slice(0, max);
}

