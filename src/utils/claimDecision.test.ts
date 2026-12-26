/**
 * Unit tests for pendingClaimCount and claim decision batch helpers.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClaimDecisionBatchPlan,
  computeItemStateOnClaimWithdraw,
  computeNextPendingCountOnClaimAdd,
} from './claimDecision.ts';

test('computeNextPendingCountOnClaimAdd increments numeric counts and handles legacy items', () => {
  assert.equal(computeNextPendingCountOnClaimAdd('open', 0), 1);
  assert.equal(computeNextPendingCountOnClaimAdd('claim_requested', 1), 2);
  assert.equal(computeNextPendingCountOnClaimAdd('open', undefined), 1);
  assert.equal(computeNextPendingCountOnClaimAdd('claim_requested', undefined), 2);
});

test('computeItemStateOnClaimWithdraw keeps claim_requested when sibling pending claims exist', () => {
  assert.deepEqual(computeItemStateOnClaimWithdraw(2), {
    nextStatus: 'claim_requested',
    nextPendingCount: 1,
  });
  assert.deepEqual(computeItemStateOnClaimWithdraw(3), {
    nextStatus: 'claim_requested',
    nextPendingCount: 2,
  });
});

test('computeItemStateOnClaimWithdraw reopens item when last pending claim is withdrawn', () => {
  assert.deepEqual(computeItemStateOnClaimWithdraw(1), {
    nextStatus: 'open',
    nextPendingCount: 0,
  });
  assert.deepEqual(computeItemStateOnClaimWithdraw(undefined), {
    nextStatus: 'open',
    nextPendingCount: 0,
  });
  assert.deepEqual(computeItemStateOnClaimWithdraw(0), {
    nextStatus: 'open',
    nextPendingCount: 0,
  });
});

test('computeClaimDecisionBatchPlan auto-rejects competing claims on approval and reopens on last rejection', () => {
  assert.deepEqual(computeClaimDecisionBatchPlan('c1', 'approved', ['c1', 'c2']), {
    nextItemStatus: 'verified',
    autoRejectedIds: ['c2'],
  });
  assert.deepEqual(computeClaimDecisionBatchPlan('c1', 'rejected', ['c1', 'c2']), {
    nextItemStatus: 'claim_requested',
    autoRejectedIds: [],
  });
  assert.deepEqual(computeClaimDecisionBatchPlan('c1', 'rejected', ['c1']), {
    nextItemStatus: 'open',
    autoRejectedIds: [],
  });
});
