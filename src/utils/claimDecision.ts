/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure helpers for claim decision plans and atomic item-deletion batch grouping.
 */

export interface ClaimDecisionBatchPlan {
  nextItemStatus: 'verified' | 'open' | 'claim_requested';
  autoRejectedIds: string[];
}

export function computeClaimDecisionBatchPlan(
  targetClaimId: string,
  decision: 'approved' | 'rejected',
  freshPendingClaimIds: string[]
): ClaimDecisionBatchPlan {
  const otherPendingIds = freshPendingClaimIds.filter((id) => id !== targetClaimId);
  if (decision === 'approved') {
    return {
      nextItemStatus: 'verified',
      autoRejectedIds: otherPendingIds,
    };
  }
  return {
    nextItemStatus: otherPendingIds.length === 0 ? 'open' : 'claim_requested',
    autoRejectedIds: [],
  };
}

export async function decideClaimWithFreshPending(deps: {
  claimId: string;
  itemId: string;
  decision: 'approved' | 'rejected';
  queryPendingClaimIds: (itemId: string) => Promise<string[]>;
  commitDecisionBatch: (plan: ClaimDecisionBatchPlan) => Promise<ClaimDecisionBatchPlan | void>;
}): Promise<ClaimDecisionBatchPlan> {
  const freshPendingIds = await deps.queryPendingClaimIds(deps.itemId);
  const plan = computeClaimDecisionBatchPlan(deps.claimId, deps.decision, freshPendingIds);
  const committedPlan = await deps.commitDecisionBatch(plan);
  return committedPlan ?? plan;
}

export interface ClaimDeleteGroup<T> {
  claimRef: T;
  ownMessageRefs: T[];
  otherMessageRefs: T[];
}

export function planItemDeleteBatches<T>(
  claimGroups: ClaimDeleteGroup<T>[],
  standaloneRefs: T[],
  maxBatchSize = 450
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];

  const flush = () => {
    if (current.length > 0) {
      batches.push(current);
      current = [];
    }
  };

  for (const group of claimGroups) {
    let remainingOwn = group.ownMessageRefs;
    const neededWithAll = remainingOwn.length + group.otherMessageRefs.length + 1;
    if (neededWithAll > maxBatchSize && remainingOwn.length > 0) {
      const keepOwnCount = Math.max(0, maxBatchSize - group.otherMessageRefs.length - 1);
      const excessOwn = remainingOwn.slice(0, remainingOwn.length - keepOwnCount);
      remainingOwn = remainingOwn.slice(remainingOwn.length - keepOwnCount);
      for (let i = 0; i < excessOwn.length; i += maxBatchSize) {
        flush();
        batches.push(excessOwn.slice(i, i + maxBatchSize));
      }
    }

    const atomicUnit = [...remainingOwn, ...group.otherMessageRefs, group.claimRef];
    if (current.length > 0 && current.length + atomicUnit.length > maxBatchSize) {
      flush();
    }
    if (atomicUnit.length <= maxBatchSize) {
      current.push(...atomicUnit);
    } else {
      for (let i = 0; i < atomicUnit.length; i += maxBatchSize) {
        flush();
        batches.push(atomicUnit.slice(i, i + maxBatchSize));
      }
    }
  }

  for (const ref of standaloneRefs) {
    if (current.length >= maxBatchSize) {
      flush();
    }
    current.push(ref);
  }
  flush();
  return batches;
}
