/**
 * Emulator-backed Firestore security rules test suite.
 * Run locally with Java installed via: npm run test:emulator
 */

import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  orderBy,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const MASTER_UID = 'nFdIhTjOOqMqMG4y1KIT550Qf5m1';
const MASTER_EMAIL = 'root-admin@owner.test.invalid';
const FINDER_UID = 'studentFinder01';
const FINDER_EMAIL = 'finder@nileuniversity.edu.ng';
const CLAIMANT_UID = 'studentClaimant02';
const CLAIMANT_EMAIL = 'claimant@nileuniversity.edu.ng';
const INTRUDER_UID = 'studentIntruder03';
const INTRUDER_EMAIL = 'intruder@nileuniversity.edu.ng';

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'kempt-coyote-nc70r',
    firestore: {
      rules: readFileSync(resolve('firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

const verifiedToken = (email: string) => ({
  email,
  email_verified: true,
});

test('unauthenticated users and unverified or non-Nile accounts are denied', async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  const unverified = testEnv.authenticatedContext('u1', { email: FINDER_EMAIL, email_verified: false }).firestore();
  const externalGmail = testEnv.authenticatedContext('u2', verifiedToken('outsider@example.com')).firestore();
  const mixedCaseNile = testEnv.authenticatedContext('u3', verifiedToken('Student@NileUniversity.edu.ng')).firestore();

  await assertFails(getDoc(doc(unauth, 'items/item1')));
  await assertFails(getDoc(doc(unverified, 'items/item1')));
  await assertFails(getDoc(doc(externalGmail, 'items/item1')));
  await assertFails(
    setDoc(doc(externalGmail, 'users/u2'), {
      name: 'Outsider',
      email: 'outsider@example.com',
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(externalGmail, 'items/extItem1'), {
      title: 'External Lost Item',
      type: 'lost',
      category: 'other',
      description: 'Should be blocked.',
      location: 'Main Gate',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: 'u2',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(mixedCaseNile, 'users/u3'), {
      name: 'Verified Student',
      email: 'Student@NileUniversity.edu.ng',
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );
});

test('master admin unverified token is rejected', async () => {
  const unverifiedMaster = testEnv.authenticatedContext(MASTER_UID, {
    email: MASTER_EMAIL,
    email_verified: false,
  }).firestore();
  await assertFails(getDoc(doc(unverifiedMaster, 'items/item1')));
});

test('student_id item with imageUrl is rejected by Firestore rules', async () => {
  const db = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(db, 'items/idCard1'), {
      title: 'Found ID Card',
      type: 'found',
      category: 'student_id',
      description: 'Found near Nile House.',
      location: 'Nile House',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      isSensitiveId: true,
      imageUrl: 'data:image/png;base64,AAAA',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test('client cannot spoof createdAt or inject extra fields on items', async () => {
  const db = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(db, 'items/itemFuture'), {
      title: 'Casio Calculator',
      type: 'found',
      category: 'calculator',
      description: 'Found in Block C.',
      location: 'Block C',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: '9999-01-01T00:00:00Z',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(db, 'items/itemPii'), {
      title: 'Casio Calculator',
      type: 'found',
      category: 'calculator',
      description: 'Found in Block C.',
      location: 'Block C',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      authorEmail: FINDER_EMAIL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test('batched item + private + secret write succeeds, and intruder cannot squat private subcollections', async () => {
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const batch = writeBatch(finderDb);
  batch.set(doc(finderDb, 'items/calc1'), {
    title: 'Casio Calculator',
    type: 'found',
    category: 'calculator',
    description: 'Found in Block C.',
    location: 'Block C',
    status: 'open',
    holdingLocation: 'finder_holding',
    authorId: FINDER_UID,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(finderDb, 'items/calc1/private/details'), {
    itemId: 'calc1',
    authorId: FINDER_UID,
    authorName: 'Chidera',
    authorEmail: FINDER_EMAIL,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(finderDb, 'items/calc1/secrets/verification'), {
    itemId: 'calc1',
    authorId: FINDER_UID,
    expectedAnswer: 'Red sticker on back',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(intruderDb, 'items/calc1/private/spoof'), {
      itemId: 'calc1',
      authorId: INTRUDER_UID,
      authorName: 'Intruder',
      authorEmail: INTRUDER_EMAIL,
      createdAt: serverTimestamp(),
    })
  );
});

test('claim creation requires deterministic ID, blocks self-claims, lets finder read, and gates handover details', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/foundPhone1'), {
      title: 'Black Android Phone',
      type: 'found',
      category: 'phone_tech',
      description: 'Found near Library.',
      location: 'Library',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/foundPhone1/private/details'), {
      itemId: 'foundPhone1',
      authorId: FINDER_UID,
      authorName: 'Chidera',
      authorEmail: FINDER_EMAIL,
      createdAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Random non-deterministic claim ID rejected
  await assertFails(
    setDoc(doc(claimantDb, 'claims/randomId'), {
      itemId: 'foundPhone1',
      itemTitle: 'Black Android Phone',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Self-claim rejected
  await assertFails(
    setDoc(doc(finderDb, `claims/foundPhone1_${FINDER_UID}`), {
      itemId: 'foundPhone1',
      itemTitle: 'Black Android Phone',
      claimantId: FINDER_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Flipping item to claim_requested without a claim doc fails
  await assertFails(
    updateDoc(doc(intruderDb, 'items/foundPhone1'), {
      status: 'claim_requested',
      updatedAt: serverTimestamp(),
    })
  );

  // Valid batched claim + privateClaim + item transition succeeds
  const claimId = `foundPhone1_${CLAIMANT_UID}`;
  const claimBatch = writeBatch(claimantDb);
  claimBatch.set(doc(claimantDb, `claims/${claimId}`), {
    itemId: 'foundPhone1',
    itemTitle: 'Black Android Phone',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  claimBatch.set(doc(claimantDb, `items/foundPhone1/privateClaims/${claimId}`), {
    itemId: 'foundPhone1',
    claimId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Aisha',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: 'Abuja mosque lockscreen',
    createdAt: serverTimestamp(),
  });
  claimBatch.update(doc(claimantDb, 'items/foundPhone1'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(claimBatch.commit());

  // Finder can read the claim, and claimant cannot read private/details before approval
  await assertSucceeds(getDoc(doc(finderDb, `claims/${claimId}`)));
  await assertFails(getDoc(doc(claimantDb, 'items/foundPhone1/private/details')));

  // Second student can still submit a competing claim while item is claim_requested
  const intruderClaimId = `foundPhone1_${INTRUDER_UID}`;
  const competingBatch = writeBatch(intruderDb);
  competingBatch.set(doc(intruderDb, `claims/${intruderClaimId}`), {
    itemId: 'foundPhone1',
    itemTitle: 'Black Android Phone',
    claimantId: INTRUDER_UID,
    finderId: FINDER_UID,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  competingBatch.set(doc(intruderDb, `items/foundPhone1/privateClaims/${intruderClaimId}`), {
    itemId: 'foundPhone1',
    claimId: intruderClaimId,
    claimantId: INTRUDER_UID,
    claimantName: 'Bello',
    claimantEmail: INTRUDER_EMAIL,
    submittedAnswer: 'Dark grey case',
    createdAt: serverTimestamp(),
  });
  competingBatch.update(doc(intruderDb, 'items/foundPhone1'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(competingBatch.commit());

  // Intruder cannot spoof claim_approved notification
  await assertFails(
    setDoc(doc(intruderDb, 'notifications/spoof1'), {
      recipientUid: CLAIMANT_UID,
      fromUid: INTRUDER_UID,
      type: 'claim_approved',
      title: 'Claim approved',
      message: 'Your ownership claim was approved.',
      read: false,
      itemId: 'foundPhone1',
      claimId,
      createdAt: serverTimestamp(),
    })
  );

  // Finder approves claim atomically with item status -> verified and sends valid notification
  const approveBatch = writeBatch(finderDb);
  approveBatch.update(doc(finderDb, `claims/${claimId}`), {
    status: 'approved',
    updatedAt: serverTimestamp(),
  });
  approveBatch.update(doc(finderDb, 'items/foundPhone1'), {
    status: 'verified',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(approveBatch.commit());

  // Terminal claim cannot be reverted back to pending or rejected after approval
  await assertFails(
    updateDoc(doc(finderDb, `claims/${claimId}`), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(finderDb, `notifications/claim_approved_${claimId}`), {
      recipientUid: CLAIMANT_UID,
      fromUid: FINDER_UID,
      type: 'claim_approved',
      title: 'Claim approved',
      message: 'Your ownership claim was approved.',
      read: false,
      itemId: 'foundPhone1',
      claimId,
      createdAt: serverTimestamp(),
    })
  );

  // Approved claimant can now read finder's handover contact details
  await assertSucceeds(getDoc(doc(claimantDb, 'items/foundPhone1/private/details')));

  // Another student cannot file a new claim once the item is already verified
  const fourthUid = 'studentFourth04';
  const fourthEmail = 'fourth@nileuniversity.edu.ng';
  const fourthDb = testEnv.authenticatedContext(fourthUid, verifiedToken(fourthEmail)).firestore();
  const lateClaimId = `foundPhone1_${fourthUid}`;
  const lateBatch = writeBatch(fourthDb);
  lateBatch.set(doc(fourthDb, `claims/${lateClaimId}`), {
    itemId: 'foundPhone1',
    itemTitle: 'Black Android Phone',
    claimantId: fourthUid,
    finderId: FINDER_UID,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  lateBatch.set(doc(fourthDb, `items/foundPhone1/privateClaims/${lateClaimId}`), {
    itemId: 'foundPhone1',
    claimId: lateClaimId,
    claimantId: fourthUid,
    claimantName: 'Tunde',
    claimantEmail: fourthEmail,
    submittedAnswer: 'Gold ring case',
    createdAt: serverTimestamp(),
  });
  lateBatch.update(doc(fourthDb, 'items/foundPhone1'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertFails(lateBatch.commit());

  // Denied: owner cannot delete a verified found item after approving a claim (admin cleanup only)
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertFails(deleteDoc(doc(finderDb, 'items/foundPhone1')));
  await assertSucceeds(deleteDoc(doc(masterDb, 'items/foundPhone1')));
});

test('media/full and thumbUrl allowed for regular items and denied for student_id', async () => {
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const validBatch = writeBatch(finderDb);
  validBatch.set(doc(finderDb, 'items/bag1'), {
    title: 'Black Backpack',
    type: 'found',
    category: 'bag_backpack',
    description: 'Found near Nile House.',
    location: 'Nile House',
    status: 'open',
    holdingLocation: 'finder_holding',
    authorId: FINDER_UID,
    thumbUrl: 'data:image/jpeg;base64,AAAA',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  validBatch.set(doc(finderDb, 'items/bag1/media/full'), {
    itemId: 'bag1',
    authorId: FINDER_UID,
    dataUrl: 'data:image/jpeg;base64,AAAA',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(validBatch.commit());
  await assertSucceeds(getDoc(doc(finderDb, 'items/bag1/media/full')));

  // Direct media/full write under a student_id item is denied
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'items/id2'), {
      title: 'A student ID card was found',
      type: 'found',
      category: 'student_id',
      description: 'Handed to security.',
      location: 'Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      isSensitiveId: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
  await assertFails(
    setDoc(doc(finderDb, 'items/id2/media/full'), {
      itemId: 'id2',
      authorId: FINDER_UID,
      dataUrl: 'data:image/jpeg;base64,AAAA',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(finderDb, 'items/id2/media/full')));
});

test('list queries enforce limit <= 50 and block unpaginated reads', async () => {
  const db = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  await assertSucceeds(getDocs(query(collection(db, 'items'), limit(50))));
  await assertFails(getDocs(query(collection(db, 'items'), limit(51))));
  await assertFails(getDocs(collection(db, 'items')));
});

test('atomic batch approval rejects competing pending claim and blocks approving when item is returned', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/calc2'), {
      title: 'Scientific Calculator',
      type: 'found',
      category: 'calculator',
      description: 'Blue case.',
      location: 'Congo House',
      status: 'claim_requested',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/calc2_${CLAIMANT_UID}`), {
      itemId: 'calc2',
      itemTitle: 'Scientific Calculator',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/calc2_${INTRUDER_UID}`), {
      itemId: 'calc2',
      itemTitle: 'Scientific Calculator',
      claimantId: INTRUDER_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const batch = writeBatch(finderDb);
  batch.update(doc(finderDb, `claims/calc2_${CLAIMANT_UID}`), { status: 'approved', updatedAt: serverTimestamp() });
  batch.update(doc(finderDb, 'items/calc2'), { status: 'verified', updatedAt: serverTimestamp() });
  batch.update(doc(finderDb, `claims/calc2_${INTRUDER_UID}`), { status: 'rejected', updatedAt: serverTimestamp() });
  await assertSucceeds(batch.commit());

  // Once item is returned, approving any claim on it must fail
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'items/returnedItem'), {
      title: 'Keys',
      type: 'found',
      category: 'keys',
      description: '3 keys',
      location: 'Gate',
      status: 'returned',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(ctx.firestore(), `claims/returnedItem_${CLAIMANT_UID}`), {
      itemId: 'returnedItem',
      itemTitle: 'Keys',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
  const badApprove = writeBatch(finderDb);
  badApprove.update(doc(finderDb, `claims/returnedItem_${CLAIMANT_UID}`), { status: 'approved', updatedAt: serverTimestamp() });
  badApprove.update(doc(finderDb, 'items/returnedItem'), { status: 'verified', updatedAt: serverTimestamp() });
  await assertFails(badApprove.commit());
});

test('security role follows least privilege: allowed on desk items, denied deletes, roles, users, and finder secrets', async () => {
  const SEC_UID = 'securityOfficer01';
  const SEC_EMAIL = 'security.officer@nileuniversity.edu.ng';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `roles/${SEC_UID}`), {
      email: SEC_EMAIL,
      role: 'security',
      assignedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/gateItem'), {
      title: 'Student Wallet',
      type: 'found',
      category: 'other',
      description: 'Black wallet',
      location: 'Main Gate',
      status: 'claim_requested',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/gateItem/secrets/verification'), {
      itemId: 'gateItem',
      authorId: FINDER_UID,
      expectedAnswer: 'Green bank card',
      createdAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/gateItem_${CLAIMANT_UID}`), {
      itemId: 'gateItem',
      itemTitle: 'Student Wallet',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/finderItem'), {
      title: 'Laptop Charger',
      type: 'found',
      category: 'phone_tech',
      description: 'USB-C',
      location: 'Library',
      status: 'claim_requested',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/finderItem/secrets/verification'), {
      itemId: 'finderItem',
      authorId: FINDER_UID,
      expectedAnswer: '65W Dell',
      createdAt: new Date(),
    });
  });

  const secDb = testEnv.authenticatedContext(SEC_UID, verifiedToken(SEC_EMAIL)).firestore();
  // Allowed: read desk secret and approve desk claim in batch
  await assertSucceeds(getDoc(doc(secDb, 'items/gateItem/secrets/verification')));
  const secApprove = writeBatch(secDb);
  secApprove.update(doc(secDb, `claims/gateItem_${CLAIMANT_UID}`), { status: 'approved', updatedAt: serverTimestamp() });
  secApprove.update(doc(secDb, 'items/gateItem'), { status: 'verified', updatedAt: serverTimestamp() });
  await assertSucceeds(secApprove.commit());

  // Denied: read finder_holding secret, edit ownership/custody item fields, delete items, list users/roles, write roles
  await assertFails(getDoc(doc(secDb, 'items/finderItem/secrets/verification')));
  await assertFails(updateDoc(doc(secDb, 'items/gateItem'), { holdingLocation: 'finder_holding', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(secDb, 'items/gateItem'), { category: 'other', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(secDb, 'items/gateItem')));
  await assertFails(getDocs(query(collection(secDb, 'users'), limit(10))));
  await assertFails(getDocs(query(collection(secDb, 'roles'), limit(10))));
  await assertFails(setDoc(doc(secDb, `roles/${INTRUDER_UID}`), {
    role: 'security',
    email: INTRUDER_EMAIL,
    assignedAt: serverTimestamp(),
  }));
});

test('users profile email must match verified auth token and only master admin writes roles/invites/admins', async () => {
  const DELEGATED_UID = 'delegatedAdmin01';
  const DELEGATED_EMAIL = 'delegated@nileuniversity.edu.ng';
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `admins/${DELEGATED_UID}`), {
      enabled: true,
      email: DELEGATED_EMAIL,
      updatedAt: new Date(),
    });
  });

  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();
  await assertSucceeds(
    setDoc(doc(intruderDb, `users/${INTRUDER_UID}`), {
      name: 'Intruder',
      email: INTRUDER_EMAIL,
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(intruderDb, `users/${INTRUDER_UID}`), {
      name: 'Intruder',
      email: FINDER_EMAIL,
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );

  const delegatedDb = testEnv.authenticatedContext(DELEGATED_UID, verifiedToken(DELEGATED_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(delegatedDb, `staffInvites/${INTRUDER_EMAIL}`), {
      email: INTRUDER_EMAIL,
      role: 'security',
      assignedAt: serverTimestamp(),
    })
  );

  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertSucceeds(
    setDoc(doc(masterDb, `staffInvites/${INTRUDER_EMAIL}`), {
      email: INTRUDER_EMAIL,
      role: 'security',
      assignedAt: serverTimestamp(),
    })
  );
});

test('explicit /roles/{uid} student override blocks access even if a stale /staffInvites doc exists', async () => {
  const STAFF_UID = 'staffUser04';
  const STAFF_EMAIL = 'officer@nileuniversity.edu.ng';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `staffInvites/${STAFF_EMAIL}`), {
      email: STAFF_EMAIL,
      role: 'security',
      assignedAt: new Date(),
    });
    await setDoc(doc(adminDb, `roles/${STAFF_UID}`), {
      email: STAFF_EMAIL,
      role: 'student',
      assignedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/lockedItem'), {
      title: 'Keys',
      type: 'found',
      category: 'keys',
      description: 'Bunch of 3 keys.',
      location: 'Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/lockedItem/private/details'), {
      itemId: 'lockedItem',
      authorId: FINDER_UID,
      authorName: 'Chidera',
      authorEmail: FINDER_EMAIL,
      createdAt: new Date(),
    });
  });

  const revokedDb = testEnv.authenticatedContext(STAFF_UID, verifiedToken(STAFF_EMAIL)).firestore();
  await assertFails(getDoc(doc(revokedDb, 'items/lockedItem/private/details')));
});

test('student_id blocks thumbUrl, users block self-role escalation, and UID-mismatched master email is denied', async () => {
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(finderDb, 'items/idWithThumb'), {
      title: 'A student ID card was found',
      type: 'found',
      category: 'student_id',
      description: 'Found near Library.',
      location: 'Library',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      isSensitiveId: true,
      thumbUrl: 'data:image/jpeg;base64,AAAA',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Student cannot self-assign admin/security role on /users/{uid}
  await assertFails(
    setDoc(doc(finderDb, `users/${FINDER_UID}`), {
      name: 'Finder',
      email: FINDER_EMAIL,
      role: 'admin',
      createdAt: serverTimestamp(),
    })
  );

  // UID mismatch even with master email cannot access or write /admins
  const spoofMasterDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertFails(
    setDoc(doc(spoofMasterDb, `admins/${INTRUDER_UID}`), {
      enabled: true,
      email: MASTER_EMAIL,
      updatedAt: serverTimestamp(),
    })
  );

  // Verified master admin can grant delegated admin, and delegated admin can read private/details
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertSucceeds(
    setDoc(doc(masterDb, `admins/${CLAIMANT_UID}`), {
      enabled: true,
      email: CLAIMANT_EMAIL,
      updatedAt: serverTimestamp(),
    })
  );
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'items/deskCheck'), {
      title: 'Bottle',
      type: 'found',
      category: 'other',
      description: 'Steel bottle',
      location: 'Main Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(ctx.firestore(), 'items/deskCheck/private/details'), {
      itemId: 'deskCheck',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt: new Date(),
    });
  });
  const delegatedDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  await assertSucceeds(getDoc(doc(delegatedDb, 'items/deskCheck/private/details')));
});

test('notification rules allow valid claim_received/match_alert/item_returned and block spoofing or deprecated admin_review', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/foundBag'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'Found in Block B.',
      location: 'Block B',
      status: 'claim_requested',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/lostBag'), {
      title: 'Blue Bag',
      type: 'lost',
      category: 'bag_backpack',
      description: 'Lost in Block B.',
      location: 'Block B',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: CLAIMANT_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/foundBag_${CLAIMANT_UID}`), {
      itemId: 'foundBag',
      itemTitle: 'Blue Bag',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  const bagClaimId = `foundBag_${CLAIMANT_UID}`;

  // Valid claim_received from claimant to finder (deterministic ID)
  await assertSucceeds(
    setDoc(doc(claimantDb, `notifications/claim_received_${bagClaimId}`), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'claim_received',
      title: 'New claim on your item',
      message: 'A new ownership claim was filed for your item.',
      read: false,
      itemId: 'foundBag',
      claimId: bagClaimId,
      createdAt: serverTimestamp(),
    })
  );

  // Intruder cannot spoof item_returned or match_alert without an owned source item
  await assertFails(
    setDoc(doc(intruderDb, 'notifications/item_returned_foundBag'), {
      recipientUid: FINDER_UID,
      fromUid: INTRUDER_UID,
      type: 'item_returned',
      title: 'Item returned',
      message: 'Your reported item was marked returned.',
      read: false,
      itemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(intruderDb, 'notifications/match_foundBag_lostBag'), {
      recipientUid: CLAIMANT_UID,
      fromUid: INTRUDER_UID,
      type: 'match_alert',
      title: 'Possible item match',
      message: 'A possible match was found for your report.',
      read: false,
      itemId: 'lostBag',
      sourceItemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );

  // Finder can send valid match_alert backed by opposite-type sourceItemId with deterministic ID
  await assertSucceeds(
    setDoc(doc(finderDb, 'notifications/match_foundBag_lostBag'), {
      recipientUid: CLAIMANT_UID,
      fromUid: FINDER_UID,
      type: 'match_alert',
      title: 'Possible item match',
      message: 'A possible match was found for your report.',
      read: false,
      itemId: 'lostBag',
      sourceItemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );

  // item_returned is denied before item status is actually 'returned'
  await assertFails(
    setDoc(doc(finderDb, 'notifications/item_returned_foundBag'), {
      recipientUid: FINDER_UID,
      fromUid: FINDER_UID,
      type: 'item_returned',
      title: 'Item returned',
      message: 'Your reported item was marked returned.',
      read: false,
      itemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'items/foundBag'), { status: 'returned' });
  });

  // item_returned succeeds with deterministic ID once item is marked returned
  await assertSucceeds(
    setDoc(doc(finderDb, 'notifications/item_returned_foundBag'), {
      recipientUid: FINDER_UID,
      fromUid: FINDER_UID,
      type: 'item_returned',
      title: 'Item returned',
      message: 'Your reported item was marked returned.',
      read: false,
      itemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'notifications/nAdminDenied'), {
      recipientUid: 'admin',
      fromUid: FINDER_UID,
      type: 'admin_review',
      title: 'Review needed',
      message: 'A campus record needs administrator review.',
      read: false,
      itemId: 'foundBag',
      createdAt: serverTimestamp(),
    })
  );
});

test('claim chat allows finder/claimant messages on active claims and blocks intruders, role spoofing, and closed claims', async () => {
  const claimId = `chatItem_${CLAIMANT_UID}`;
  const rejectedClaimId = `chatItem_${INTRUDER_UID}`;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/chatItem'), {
      title: 'Black HP Charger',
      type: 'found',
      category: 'phone_tech',
      description: 'Found in Engineering Block.',
      location: 'Engineering Block',
      status: 'verified',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimId}`), {
      itemId: 'chatItem',
      itemTitle: 'Black HP Charger',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'approved',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${rejectedClaimId}`), {
      itemId: 'chatItem',
      itemTitle: 'Black HP Charger',
      claimantId: INTRUDER_UID,
      finderId: FINDER_UID,
      status: 'rejected',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Allowed: claimant and finder message each other and read the thread
  await assertSucceeds(
    setDoc(doc(claimantDb, `claims/${claimId}/messages/m1`), {
      senderId: CLAIMANT_UID,
      senderRole: 'Claimant',
      text: 'Hello, I can pick it up at the Main Gate at 2pm.',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(finderDb, `claims/${claimId}/messages/m2`), {
      senderId: FINDER_UID,
      senderRole: 'Finder',
      text: 'Works for me, see you by 2pm.',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDocs(query(collection(claimantDb, `claims/${claimId}/messages`), limit(20))));

  // Denied: third-party student cannot read or write chat messages
  await assertFails(getDocs(query(collection(intruderDb, `claims/${claimId}/messages`), limit(20))));
  await assertFails(
    setDoc(doc(intruderDb, `claims/${claimId}/messages/mIntruder`), {
      senderId: INTRUDER_UID,
      senderRole: 'Claimant',
      text: 'Let me in too.',
      createdAt: serverTimestamp(),
    })
  );

  // Denied: claimant cannot spoof Admin role label
  await assertFails(
    setDoc(doc(claimantDb, `claims/${claimId}/messages/mSpoofRole`), {
      senderId: CLAIMANT_UID,
      senderRole: 'Admin',
      text: 'Impersonating admin',
      createdAt: serverTimestamp(),
    })
  );

  // Denied: rejected claim cannot receive new messages
  await assertFails(
    setDoc(doc(intruderDb, `claims/${rejectedClaimId}/messages/mClosed`), {
      senderId: INTRUDER_UID,
      senderRole: 'Claimant',
      text: 'Still trying after rejection.',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: claimant and finder can send scoped chat_message notifications using deterministic chat_{claimId}_{recipientUid} IDs
  const finderChatNotifId = `chat_${claimId}_${FINDER_UID}`;
  const claimantChatNotifId = `chat_${claimId}_${CLAIMANT_UID}`;
  await assertSucceeds(
    setDoc(doc(claimantDb, `notifications/${finderChatNotifId}`), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );
  // Allowed: in-place overwrite keeps read:false and refreshes createdAt without spamming new docs
  await assertSucceeds(
    setDoc(doc(claimantDb, `notifications/${finderChatNotifId}`), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(finderDb, `notifications/${claimantChatNotifId}`), {
      recipientUid: CLAIMANT_UID,
      fromUid: FINDER_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );

  // Denied: random-ID chat_message notification is blocked to prevent notification spam
  await assertFails(
    setDoc(doc(claimantDb, 'notifications/nChatRandomSpam'), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );

  // Denied: intruder cannot send chat_message notification, and finder cannot target unrelated user
  await assertFails(
    setDoc(doc(intruderDb, `notifications/chat_${claimId}_${FINDER_UID}`), {
      recipientUid: FINDER_UID,
      fromUid: INTRUDER_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, `notifications/chat_${claimId}_${INTRUDER_UID}`), {
      recipientUid: INTRUDER_UID,
      fromUid: FINDER_UID,
      type: 'chat_message',
      title: 'New handover message',
      message: 'You have a new message in your item handover chat.',
      read: false,
      itemId: 'chatItem',
      claimId,
      createdAt: serverTimestamp(),
    })
  );

  // Denied: finder and intruder cannot delete claimant's chat message; Allowed: sender deletes own message or admin deletes any
  await assertFails(deleteDoc(doc(finderDb, `claims/${claimId}/messages/m1`)));
  await assertFails(deleteDoc(doc(intruderDb, `claims/${claimId}/messages/m1`)));
  await assertSucceeds(deleteDoc(doc(claimantDb, `claims/${claimId}/messages/m1`)));
  await assertSucceeds(deleteDoc(doc(finderDb, `claims/${claimId}/messages/m2`)));

  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertSucceeds(
    setDoc(doc(claimantDb, `claims/${claimId}/messages/m3`), {
      senderId: CLAIMANT_UID,
      senderRole: 'Claimant',
      text: 'One more note before handover.',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(deleteDoc(doc(masterDb, `claims/${claimId}/messages/m3`)));
});

test('rejected claimant can resubmit once atomically, second retry and unauthorized users are denied', async () => {
  const claimId = `retryItem_${CLAIMANT_UID}`;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/retryItem'), {
      title: 'Green Power Bank',
      type: 'found',
      category: 'power_bank',
      description: 'Found in Cafeteria.',
      location: 'Central Cafeteria',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimId}`), {
      itemId: 'retryItem',
      itemTitle: 'Green Power Bank',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'rejected',
      resubmitted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `items/retryItem/privateClaims/${claimId}`), {
      itemId: 'retryItem',
      claimId,
      claimantId: CLAIMANT_UID,
      claimantName: 'Aisha',
      claimantEmail: CLAIMANT_EMAIL,
      submittedAnswer: 'First guess',
      createdAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Allowed: finder queries fresh pending claims scoped by finderId; Denied: intruder queries pending claims
  await assertSucceeds(
    getDocs(
      query(
        collection(finderDb, 'claims'),
        where('itemId', '==', 'retryItem'),
        where('status', '==', 'pending'),
        where('finderId', '==', FINDER_UID),
        limit(50)
      )
    )
  );
  await assertFails(
    getDocs(
      query(
        collection(intruderDb, 'claims'),
        where('itemId', '==', 'retryItem'),
        where('status', '==', 'pending'),
        limit(50)
      )
    )
  );

  // Denied: another user cannot resubmit claimant's rejected claim
  const intruderRetry = writeBatch(intruderDb);
  intruderRetry.update(doc(intruderDb, `claims/${claimId}`), {
    status: 'pending',
    resubmitted: true,
    updatedAt: serverTimestamp(),
  });
  intruderRetry.update(doc(intruderDb, `items/retryItem/privateClaims/${claimId}`), {
    submittedAnswer: 'Hijacked answer',
    updatedAt: serverTimestamp(),
  });
  intruderRetry.update(doc(intruderDb, 'items/retryItem'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertFails(intruderRetry.commit());

  // Denied: updating privateClaims answer alone without atomic claims resubmission fails
  await assertFails(
    updateDoc(doc(claimantDb, `items/retryItem/privateClaims/${claimId}`), {
      submittedAnswer: 'Unpaired edit',
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: claimant resubmits once atomically with privateClaims + item status
  const retryBatch = writeBatch(claimantDb);
  retryBatch.update(doc(claimantDb, `claims/${claimId}`), {
    status: 'pending',
    resubmitted: true,
    updatedAt: serverTimestamp(),
  });
  retryBatch.update(doc(claimantDb, `items/retryItem/privateClaims/${claimId}`), {
    submittedAnswer: '20000mAh Oraimo with scratch on corner',
    updatedAt: serverTimestamp(),
  });
  retryBatch.update(doc(claimantDb, 'items/retryItem'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(retryBatch.commit());

  // Finder rejects the resubmitted claim
  const rejectSecond = writeBatch(finderDb);
  rejectSecond.update(doc(finderDb, `claims/${claimId}`), {
    status: 'rejected',
    updatedAt: serverTimestamp(),
  });
  rejectSecond.update(doc(finderDb, 'items/retryItem'), {
    status: 'open',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(rejectSecond.commit());

  // Denied: second resubmission is blocked because resubmitted is already true
  const secondRetryBatch = writeBatch(claimantDb);
  secondRetryBatch.update(doc(claimantDb, `claims/${claimId}`), {
    status: 'pending',
    resubmitted: true,
    updatedAt: serverTimestamp(),
  });
  secondRetryBatch.update(doc(claimantDb, `items/retryItem/privateClaims/${claimId}`), {
    submittedAnswer: 'Third try',
    updatedAt: serverTimestamp(),
  });
  secondRetryBatch.update(doc(claimantDb, 'items/retryItem'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertFails(secondRetryBatch.commit());
});

test('staff role cannot be self-assigned in /users and comes only from /roles or /staffInvites without moderation PII access', async () => {
  const STAFF_UID = 'staffFaculty01';
  const STAFF_EMAIL = 'n.okafor@nileuniversity.edu.ng';
  const INVITED_STAFF_EMAIL = 'lecturer@nileuniversity.edu.ng';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/custodyItem'), {
      title: 'Black Wallet',
      type: 'found',
      category: 'other',
      description: 'Found near Engineering Block.',
      location: 'Congo House',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/custodyItem/private/details'), {
      itemId: 'custodyItem',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt: new Date(),
    });
  });

  const staffDb = testEnv.authenticatedContext(STAFF_UID, verifiedToken(STAFF_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();

  // Denied: verified user cannot self-assign role 'staff' on /users/{uid}
  await assertFails(
    setDoc(doc(staffDb, `users/${STAFF_UID}`), {
      name: 'Ngozi Okafor',
      email: STAFF_EMAIL,
      role: 'staff',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: /users/{uid} must be created with role 'student'
  await assertSucceeds(
    setDoc(doc(staffDb, `users/${STAFF_UID}`), {
      name: 'Ngozi Okafor',
      email: STAFF_EMAIL,
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: provisioned staff member can report items, denied reading moderation PII
  await assertSucceeds(
    setDoc(doc(masterDb, `roles/${STAFF_UID}`), {
      email: STAFF_EMAIL,
      role: 'staff',
      assignedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(staffDb, 'items/staffLostMic'), {
      title: 'Missing Lecture Microphone',
      type: 'lost',
      category: 'phone_tech',
      description: 'Left on podium after morning lecture.',
      location: 'Congo House',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: STAFF_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: staff role cannot read other users' private reporter details
  await assertFails(getDoc(doc(staffDb, 'items/custodyItem/private/details')));

  // Denied: non-master user cannot write staffInvites; Allowed: master admin can provision 'staff'
  await assertFails(
    setDoc(doc(staffDb, `staffInvites/${INVITED_STAFF_EMAIL}`), {
      email: INVITED_STAFF_EMAIL,
      role: 'staff',
      assignedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(masterDb, `staffInvites/${INVITED_STAFF_EMAIL}`), {
      email: INVITED_STAFF_EMAIL,
      role: 'staff',
      assignedAt: serverTimestamp(),
    })
  );
});

test('Item 9 & 10: desk drop-offs start awaiting_dropoff, block claims until security confirms, and restrict security item updates', async () => {
  const SEC_UID = 'securityGate01';
  const SEC_EMAIL = 'gate.security@nileuniversity.edu.ng';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `roles/${SEC_UID}`), {
      email: SEC_EMAIL,
      role: 'security',
      assignedAt: new Date(),
    });
    await setDoc(doc(ctx.firestore(), 'items/finderOnlyItem'), {
      title: 'Black Earbuds Case',
      type: 'found',
      category: 'phone_tech',
      description: 'Found in Block A.',
      location: 'Block A',
      status: 'verified',
      holdingLocation: 'finder_holding',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const secDb = testEnv.authenticatedContext(SEC_UID, verifiedToken(SEC_EMAIL)).firestore();

  // Denied: regular student cannot self-confirm desk custody
  await assertFails(
    setDoc(doc(finderDb, 'items/deskBottleSelf'), {
      title: 'Green Water Bottle',
      type: 'found',
      category: 'other',
      description: 'Found outside Library.',
      location: 'Nile Main Library',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: regular student creates desk item with custodyStatus: awaiting_dropoff
  await assertSucceeds(
    setDoc(doc(finderDb, 'items/deskBottle'), {
      title: 'Green Water Bottle',
      type: 'found',
      category: 'other',
      description: 'Found outside Library.',
      location: 'Nile Main Library',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: claims are blocked while desk item is still awaiting_dropoff
  const blockedClaimId = `deskBottle_${CLAIMANT_UID}`;
  const blockedBatch = writeBatch(claimantDb);
  blockedBatch.set(doc(claimantDb, `claims/${blockedClaimId}`), {
    itemId: 'deskBottle',
    itemTitle: 'Green Water Bottle',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    holdingLocation: 'security_main_gate',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  blockedBatch.set(doc(claimantDb, `items/deskBottle/privateClaims/${blockedClaimId}`), {
    itemId: 'deskBottle',
    claimId: blockedClaimId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Aisha',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: 'Sticker on base',
    createdAt: serverTimestamp(),
  });
  blockedBatch.update(doc(claimantDb, 'items/deskBottle'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertFails(blockedBatch.commit());

  // Denied: claimant cannot confirm custodyStatus; Allowed: security confirms awaiting_dropoff -> confirmed
  await assertFails(
    updateDoc(doc(claimantDb, 'items/deskBottle'), {
      custodyStatus: 'confirmed',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(secDb, 'items/deskBottle'), {
      custodyStatus: 'confirmed',
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: claim succeeds after security confirms custody
  await assertSucceeds(blockedBatch.commit());

  // Denied: security cannot mark an unverified desk item as returned without an atomic direct_handover audit log
  await assertFails(
    updateDoc(doc(secDb, 'items/deskBottle'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(secDb, 'items/finderOnlyItem'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: security approves desk claim -> verified, then marks desk item verified -> returned
  const secApprove = writeBatch(secDb);
  secApprove.update(doc(secDb, `claims/${blockedClaimId}`), { status: 'approved', updatedAt: serverTimestamp() });
  secApprove.update(doc(secDb, 'items/deskBottle'), { status: 'verified', updatedAt: serverTimestamp() });
  await assertSucceeds(secApprove.commit());

  await assertSucceeds(
    updateDoc(doc(secDb, 'items/deskBottle'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );
});

test('Item 11 & Task 8: items reject legacy imageUrl, enforce authorId/createdAt immutability, and lock nested claims reads', async () => {
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Denied: legacy inline base64 imageUrl on items is rejected
  await assertFails(
    setDoc(doc(finderDb, 'items/legacyPhotoItem'), {
      title: 'Leather Wallet',
      type: 'found',
      category: 'other',
      description: 'Found near Cafeteria.',
      location: 'Central Cafeteria',
      status: 'open',
      holdingLocation: 'finder_holding',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      imageUrl: 'data:image/jpeg;base64,AAAA',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: student_id items cannot attach Cloud Storage HTTPS URLs
  await assertFails(
    setDoc(doc(finderDb, 'items/idHttpsPhoto'), {
      title: 'Found ID Card',
      type: 'found',
      category: 'student_id',
      description: 'Found at Nile House.',
      location: 'Nile House (Admin)',
      status: 'open',
      holdingLocation: 'security_main_gate',
      authorId: FINDER_UID,
      isSensitiveId: true,
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/demo/o/items%2Fid%2Fphoto.jpg?alt=media',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: non-sensitive items accept project-bucket owner/item-pinned Storage HTTPS URLs
  await assertSucceeds(
    setDoc(doc(finderDb, 'items/storagePhotoItem'), {
      title: 'Black Anker Power Bank',
      type: 'found',
      category: 'power_bank',
      description: 'Found near Engineering Block.',
      location: 'Engineering Block (Block C)',
      status: 'open',
      holdingLocation: 'finder_holding',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      imageUrl: `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${FINDER_UID}%2FstoragePhotoItem%2Fphoto.jpg?alt=media&token=test-token-1`,
      thumbUrl: `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${FINDER_UID}%2FstoragePhotoItem%2Fthumb.jpg?alt=media&token=test-token-2`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  await assertSucceeds(
    setDoc(doc(finderDb, 'items/immutableItem'), {
      title: 'Casio fx-991EX',
      type: 'found',
      category: 'calculator',
      description: 'Left on desk.',
      location: 'Block C',
      status: 'open',
      holdingLocation: 'finder_holding',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: author cannot mutate authorId or createdAt post-creation
  await assertFails(
    updateDoc(doc(finderDb, 'items/immutableItem'), {
      authorId: INTRUDER_UID,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(finderDb, 'items/immutableItem'), {
      createdAt: new Date('2025-01-01T00:00:00Z'),
      updatedAt: serverTimestamp(),
    })
  );

  // Nested /items/{itemId}/claims/{claimId} is readable only by claimer or admin (writes always denied)
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `items/immutableItem/claims/${CLAIMANT_UID}`), {
      claimantId: CLAIMANT_UID,
      status: 'pending',
    });
  });
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  await assertSucceeds(getDoc(doc(claimantDb, `items/immutableItem/claims/${CLAIMANT_UID}`)));
  await assertSucceeds(getDoc(doc(masterDb, `items/immutableItem/claims/${CLAIMANT_UID}`)));
  await assertFails(getDoc(doc(intruderDb, `items/immutableItem/claims/${CLAIMANT_UID}`)));
  await assertFails(
    setDoc(doc(claimantDb, `items/immutableItem/claims/${INTRUDER_UID}`), {
      claimantId: CLAIMANT_UID,
      status: 'pending',
    })
  );
});

test('mixed-case alphanumeric Nile student and invited staff emails work seamlessly in /users and /staffInvites', async () => {
  const MIXED_UID = 'alphanumStudent01';
  const MIXED_TOKEN_EMAIL = '201203014.Bello@NileUniversity.edu.ng';
  const LOWER_EMAIL = MIXED_TOKEN_EMAIL.toLowerCase();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `staffInvites/${LOWER_EMAIL}`), {
      email: LOWER_EMAIL,
      role: 'security',
      assignedAt: new Date(),
    });
  });

  const mixedDb = testEnv.authenticatedContext(MIXED_UID, verifiedToken(MIXED_TOKEN_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Allowed: lowercase email in /users doc matches mixed-case token email, and reading own lowercase staffInvite succeeds
  await assertSucceeds(
    setDoc(doc(mixedDb, `users/${MIXED_UID}`), {
      name: '201203014.Bello',
      email: LOWER_EMAIL,
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(mixedDb, `staffInvites/${LOWER_EMAIL}`)));

  // Denied: another student cannot read mixed-case staffer's invite, and spoofed email on /users fails
  await assertFails(getDoc(doc(intruderDb, `staffInvites/${LOWER_EMAIL}`)));
  await assertFails(
    setDoc(doc(mixedDb, `users/${MIXED_UID}`), {
      name: '201203014.Bello',
      email: 'someone.else@nileuniversity.edu.ng',
      role: 'student',
      createdAt: serverTimestamp(),
    })
  );
});

test('hardened owner status transitions, stale claim guards, unpaired claims, and private email anti-spoofing', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/deskFound1'), {
      title: 'Silver Keychain',
      type: 'found',
      category: 'keys',
      description: 'Handed to main gate.',
      location: 'Main Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'items/lostWallet1'), {
      title: 'Brown Wallet',
      type: 'lost',
      category: 'other',
      description: 'Lost near Library.',
      location: 'Nile Main Library',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/deskFound1_${CLAIMANT_UID}`), {
      itemId: 'deskFound1',
      itemTitle: 'Silver Keychain',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'rejected',
      resubmitted: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Denied: finder who dropped off item at campus desk cannot change item status directly
  await assertFails(
    updateDoc(doc(finderDb, 'items/deskFound1'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: owner of lost item cannot set claim_requested or verified; Allowed: mark lost item returned
  await assertFails(
    updateDoc(doc(finderDb, 'items/lostWallet1'), {
      status: 'verified',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/lostWallet1'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: permanently rejected claimant cannot flip open item to claim_requested standalone
  await assertFails(
    updateDoc(doc(claimantDb, 'items/deskFound1'), {
      status: 'claim_requested',
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: standalone claim without paired privateClaims and item transition
  await assertFails(
    setDoc(doc(intruderDb, `claims/deskFound1_${INTRUDER_UID}`), {
      itemId: 'deskFound1',
      itemTitle: 'Silver Keychain',
      claimantId: INTRUDER_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: spoofing another student's authorEmail inside private/details on item create
  const spoofBatch = writeBatch(finderDb);
  spoofBatch.set(doc(finderDb, 'items/spoofEmailItem'), {
    title: 'Black Umbrella',
    type: 'found',
    category: 'other',
    description: 'Found in Block B.',
    location: 'Block B',
    status: 'open',
    holdingLocation: 'finder_holding',
    authorId: FINDER_UID,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  spoofBatch.set(doc(finderDb, 'items/spoofEmailItem/private/details'), {
    itemId: 'spoofEmailItem',
    authorId: FINDER_UID,
    authorName: 'Chidera',
    authorEmail: CLAIMANT_EMAIL,
    createdAt: serverTimestamp(),
  });
  await assertFails(spoofBatch.commit());
});

test('claimants cannot strip privateClaims from active claims, and finders can atomically wipe claim messages when deleting their item', async () => {
  const claimId = `cleanupItem_${CLAIMANT_UID}`;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/cleanupItem'), {
      title: 'Black HP Charger',
      type: 'found',
      category: 'phone_tech',
      description: 'Found in Block B.',
      location: 'Block B',
      status: 'claim_requested',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimId}`), {
      itemId: 'cleanupItem',
      itemTitle: 'Black HP Charger',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `items/cleanupItem/privateClaims/${claimId}`), {
      itemId: 'cleanupItem',
      claimId,
      claimantId: CLAIMANT_UID,
      claimantName: 'Aisha',
      claimantEmail: CLAIMANT_EMAIL,
      submittedAnswer: 'Tape near plug',
      createdAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimId}/messages/cMsg1`), {
      senderId: CLAIMANT_UID,
      senderRole: 'Claimant',
      text: 'Can I pick this up at 2pm?',
      createdAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimId}/messages/fMsg1`), {
      senderId: FINDER_UID,
      senderRole: 'Finder',
      text: 'Yes, meet at Block B reception.',
      createdAt: new Date(),
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();

  // Denied: claimant cannot delete their privateClaims record while claim remains
  await assertFails(deleteDoc(doc(claimantDb, `items/cleanupItem/privateClaims/${claimId}`)));

  // Denied: finder cannot delete claimant's chat message alone without deleting the parent claim
  await assertFails(deleteDoc(doc(finderDb, `claims/${claimId}/messages/cMsg1`)));

  // Allowed: finder atomically deletes claimant messages + privateClaim + claim + item in one batch
  const cleanupBatch = writeBatch(finderDb);
  cleanupBatch.delete(doc(finderDb, `claims/${claimId}/messages/cMsg1`));
  cleanupBatch.delete(doc(finderDb, `claims/${claimId}/messages/fMsg1`));
  cleanupBatch.delete(doc(finderDb, `items/cleanupItem/privateClaims/${claimId}`));
  cleanupBatch.delete(doc(finderDb, `claims/${claimId}`));
  cleanupBatch.delete(doc(finderDb, 'items/cleanupItem'));
  await assertSucceeds(cleanupBatch.commit());
});

test('security hardening blocks authorEmail update spoofing, desk-held finder rejections, foreign Storage URLs, and notification spam', async () => {
  const claimId = `deskHeldItem_${CLAIMANT_UID}`;
  const createdAt = new Date();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/deskHeldItem'), {
      title: 'Silver Watch',
      type: 'found',
      category: 'other',
      description: 'Handed to main gate security.',
      location: 'Main Gate',
      status: 'claim_requested',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt,
      updatedAt: createdAt,
    });
    await setDoc(doc(adminDb, 'items/deskHeldItem/private/details'), {
      itemId: 'deskHeldItem',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt,
    });
    await setDoc(doc(adminDb, `claims/${claimId}`), {
      itemId: 'deskHeldItem',
      itemTitle: 'Silver Watch',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      createdAt,
      updatedAt: createdAt,
    });
    await setDoc(doc(adminDb, 'items/foundPeer'), {
      title: 'Black Keys',
      type: 'found',
      category: 'keys',
      description: 'Found near library.',
      location: 'Library',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: CLAIMANT_UID,
      createdAt,
      updatedAt: createdAt,
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();

  // Denied: author cannot spoof authorEmail by updating private/details after creation
  await assertFails(
    updateDoc(doc(finderDb, 'items/deskHeldItem/private/details'), {
      authorEmail: CLAIMANT_EMAIL,
    })
  );

  // Allowed: master admin can update private/details while preserving authorId and authorEmail
  await assertSucceeds(
    updateDoc(doc(masterDb, 'items/deskHeldItem/private/details'), {
      authorName: 'Finder Updated',
    })
  );

  // Denied: finder cannot unilaterally reject a claim once the item is held by Campus Security
  await assertFails(
    updateDoc(doc(finderDb, `claims/${claimId}`), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: foreign GCS / Firebase Storage bucket URL on item creation
  await assertFails(
    setDoc(doc(finderDb, 'items/foreignImgItem'), {
      title: 'Foreign Image Test',
      type: 'found',
      category: 'other',
      description: 'Trying to point to an attacker bucket.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: 'https://storage.googleapis.com/attacker-bucket/tracker.png',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: non-deterministic notification ID spam and same-type match_alert spam
  await assertFails(
    setDoc(doc(finderDb, 'notifications/randomMatchSpam1'), {
      recipientUid: CLAIMANT_UID,
      fromUid: FINDER_UID,
      type: 'match_alert',
      title: 'Possible item match',
      message: 'A possible match was found for your report.',
      read: false,
      itemId: 'foundPeer',
      sourceItemId: 'deskHeldItem',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'notifications/match_deskHeldItem_foundPeer'), {
      recipientUid: CLAIMANT_UID,
      fromUid: FINDER_UID,
      type: 'match_alert',
      title: 'Possible item match',
      message: 'A possible match was found for your report.',
      read: false,
      itemId: 'foundPeer',
      sourceItemId: 'deskHeldItem',
      createdAt: serverTimestamp(),
    })
  );
});

test('owners can edit open item details (locked once claimed) and claimants can atomically withdraw pending claims', async () => {
  const claimId = `editableFound_${CLAIMANT_UID}`;
  const createdAt = new Date();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/editableFound'), {
      title: 'Blue Scientific Calculator',
      type: 'found',
      category: 'calculator',
      description: 'Found on desk.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt,
      updatedAt: createdAt,
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();

  // Allowed: owner edits editable fields while status is 'open'
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/editableFound'), {
      title: 'Casio Blue Scientific Calculator',
      description: 'Found on desk near window.',
      location: 'Block B',
      locationDetails: 'Room 204',
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: owner cannot change immutable category or holdingLocation during edit
  await assertFails(
    updateDoc(doc(finderDb, 'items/editableFound'), {
      category: 'phone_tech',
      updatedAt: serverTimestamp(),
    })
  );

  // Claimant files a pending claim atomically
  const claimBatch = writeBatch(claimantDb);
  claimBatch.set(doc(claimantDb, `claims/${claimId}`), {
    itemId: 'editableFound',
    itemTitle: 'Casio Blue Scientific Calculator',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    status: 'pending',
    resubmitted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  claimBatch.set(doc(claimantDb, `items/editableFound/privateClaims/${claimId}`), {
    itemId: 'editableFound',
    claimId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Claimant',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: 'Initials on back',
    createdAt: serverTimestamp(),
  });
  claimBatch.update(doc(claimantDb, 'items/editableFound'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(claimBatch.commit());

  // Denied: owner cannot edit details once status is 'claim_requested'
  await assertFails(
    updateDoc(doc(finderDb, 'items/editableFound'), {
      title: 'Bait and Switch Title',
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: claimant atomically withdraws pending claim + privateClaim and reverts item to 'open'
  const withdrawBatch = writeBatch(claimantDb);
  withdrawBatch.delete(doc(claimantDb, `items/editableFound/privateClaims/${claimId}`));
  withdrawBatch.delete(doc(claimantDb, `claims/${claimId}`));
  withdrawBatch.update(doc(claimantDb, 'items/editableFound'), {
    status: 'open',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(withdrawBatch.commit());

  // Allowed again: owner can edit now that item is back to 'open'
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/editableFound'), {
      description: 'Updated description after claim withdrawal.',
      updatedAt: serverTimestamp(),
    })
  );
});

test('publicPreviews allows unauthenticated get only, denies list, enforces student_id redaction, and restricts writes to item owner', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // Allowed: author atomically creates item + sanitized publicPreview
  const createBatch = writeBatch(finderDb);
  createBatch.set(doc(finderDb, 'items/shareItem1'), {
    title: 'Silver Power Bank',
    type: 'found',
    category: 'power_bank',
    description: 'Found near Nile Main Library.',
    location: 'Nile Main Library',
    status: 'open',
    holdingLocation: 'finder_holding',
    authorId: FINDER_UID,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  createBatch.set(doc(finderDb, 'publicPreviews/shareItem1'), {
    itemId: 'shareItem1',
    type: 'found',
    category: 'power_bank',
    title: 'Silver Power Bank',
    location: 'Nile Main Library',
    status: 'open',
    holdingLocation: 'finder_holding',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(createBatch.commit());

  // Allowed: unauthenticated visitor can get a single preview by exact ID
  await assertSucceeds(getDoc(doc(unauthDb, 'publicPreviews/shareItem1')));

  // Denied: unauthenticated or verified users cannot list/scrape publicPreviews
  await assertFails(getDocs(query(collection(unauthDb, 'publicPreviews'), limit(10))));
  await assertFails(getDocs(query(collection(finderDb, 'publicPreviews'), limit(10))));

  // Denied: student_id publicPreview with non-generic title (PII leak prevention)
  const badIdBatch = writeBatch(finderDb);
  badIdBatch.set(doc(finderDb, 'items/shareId1'), {
    title: 'Student ID Card',
    type: 'found',
    category: 'student_id',
    description: 'Found at Main Gate.',
    location: 'Main Campus Gate',
    status: 'open',
    holdingLocation: 'security_main_gate',
    custodyStatus: 'awaiting_dropoff',
    isSensitiveId: true,
    authorId: FINDER_UID,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  badIdBatch.set(doc(finderDb, 'publicPreviews/shareId1'), {
    itemId: 'shareId1',
    type: 'found',
    category: 'student_id',
    title: 'ID Card for John Doe 23/0481',
    location: 'Main Campus Gate',
    status: 'open',
    holdingLocation: 'security_main_gate',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertFails(badIdBatch.commit());

  // Denied: intruder cannot update or delete another user's publicPreview
  await assertFails(
    updateDoc(doc(intruderDb, 'publicPreviews/shareItem1'), {
      title: 'Tampered Preview',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(intruderDb, 'publicPreviews/shareItem1')));
});

test('multi-photo imageUrls allows up to 3 project-bucket URLs, blocks 4+ and student_id photos, and auditLogs is strictly append-only', async () => {
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();
  const bucketPrefix = `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${FINDER_UID}%2FmultiPhotoOk%2F`;

  // Allowed: item with 3 project-bucket owner/item-pinned Storage URLs
  await assertSucceeds(
    setDoc(doc(finderDb, 'items/multiPhotoOk'), {
      title: 'Black Backpack',
      type: 'found',
      category: 'bag_backpack',
      description: 'Found near Student Centre.',
      location: 'Student Centre',
      status: 'open',
      holdingLocation: 'finder_holding',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      imageUrl: `${bucketPrefix}photo.jpg?alt=media&token=a1`,
      imageUrls: [
        `${bucketPrefix}photo.jpg?alt=media&token=a1`,
        `${bucketPrefix}photo_1.jpg?alt=media&token=a2`,
        `${bucketPrefix}photo_2.jpg?alt=media&token=a3`,
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: 4 photos exceeds the 3-photo limit
  await assertFails(
    setDoc(doc(finderDb, 'items/multiPhotoTooMany'), {
      title: 'Too Many Photos',
      type: 'found',
      category: 'bag_backpack',
      description: 'Should fail.',
      location: 'Student Centre',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrls: [
        `${bucketPrefix}0.jpg?alt=media`,
        `${bucketPrefix}1.jpg?alt=media`,
        `${bucketPrefix}2.jpg?alt=media`,
        `${bucketPrefix}3.jpg?alt=media`,
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: student_id cannot attach imageUrls
  await assertFails(
    setDoc(doc(finderDb, 'items/studentIdMultiPhoto'), {
      title: 'Found ID Card',
      type: 'found',
      category: 'student_id',
      description: 'Should fail.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      isSensitiveId: true,
      authorId: FINDER_UID,
      imageUrls: [`${bucketPrefix}id.jpg?alt=media`],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: custody_confirmed rejects non-deterministic logId even for master admin
  await assertFails(
    setDoc(doc(masterDb, 'auditLogs/log1'), {
      action: 'custody_confirmed',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'multiPhotoOk',
      summary: 'Non-deterministic log ID must fail.',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: master admin creates an immutable custody_confirmed audit log with deterministic ID
  await assertSucceeds(
    setDoc(doc(masterDb, 'auditLogs/custody_confirmed_multiPhotoOk'), {
      action: 'custody_confirmed',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'multiPhotoOk',
      summary: 'Confirmed physical custody at Main Gate.',
      createdAt: serverTimestamp(),
    })
  );

  // Denied: regular student cannot read auditLogs, spoof admin role, or log role_changed
  await assertFails(getDoc(doc(finderDb, 'auditLogs/custody_confirmed_multiPhotoOk')));
  await assertFails(
    setDoc(doc(finderDb, 'auditLogs/spoofAdmin'), {
      action: 'item_returned',
      actorId: FINDER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'multiPhotoOk',
      summary: 'Spoofed role.',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'auditLogs/spoofRoleChange'), {
      action: 'role_changed',
      actorId: FINDER_UID,
      actorRole: 'student',
      targetType: 'role',
      targetId: FINDER_UID,
      summary: 'Tried to log role change.',
      createdAt: serverTimestamp(),
    })
  );

  // Denied: even master admin cannot update or delete an existing auditLog entry (append-only)
  await assertFails(
    updateDoc(doc(masterDb, 'auditLogs/custody_confirmed_multiPhotoOk'), {
      summary: 'Tampered history.',
    })
  );
  await assertFails(deleteDoc(doc(masterDb, 'auditLogs/custody_confirmed_multiPhotoOk')));

  // Allowed: 3-slot Firestore media fallback (media/full, media/full_1, media/full_2)
  const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const fallbackBatch = writeBatch(finderDb);
  fallbackBatch.set(doc(finderDb, 'items/fallbackThree'), {
    title: 'Three Photo Watch',
    type: 'found',
    category: 'other',
    description: 'Found near Nile Main Library.',
    location: 'Nile Main Library',
    status: 'open',
    holdingLocation: 'finder_holding',
    authorId: FINDER_UID,
    thumbUrl: sampleDataUrl,
    mediaCount: 3,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  for (const mediaId of ['full', 'full_1', 'full_2']) {
    fallbackBatch.set(doc(finderDb, `items/fallbackThree/media/${mediaId}`), {
      itemId: 'fallbackThree',
      authorId: FINDER_UID,
      dataUrl: sampleDataUrl,
      createdAt: serverTimestamp(),
    });
  }
  await assertSucceeds(fallbackBatch.commit());

  // Denied: 4th media slot and mediaCount > 3 or mediaCount on student_id
  await assertFails(
    setDoc(doc(finderDb, 'items/fallbackThree/media/full_3'), {
      itemId: 'fallbackThree',
      authorId: FINDER_UID,
      dataUrl: sampleDataUrl,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/fallbackFourCount'), {
      title: 'Too Many Media Slots',
      type: 'found',
      category: 'other',
      description: 'Should fail.',
      location: 'Nile Main Library',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      mediaCount: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/studentIdMediaCount'), {
      title: 'Found ID Card',
      type: 'found',
      category: 'student_id',
      description: 'Should fail.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      isSensitiveId: true,
      authorId: FINDER_UID,
      mediaCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Denied: regular student cannot spoof staff actorRole or spam arbitrary audit log entries
  await assertFails(
    setDoc(doc(finderDb, 'auditLogs/spoofStaff'), {
      action: 'custody_confirmed',
      actorId: FINDER_UID,
      actorRole: 'staff',
      targetType: 'item',
      targetId: 'fallbackThree',
      summary: 'Spoofed staff role.',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'auditLogs/fakeReturnRandomId'), {
      action: 'item_returned',
      actorId: FINDER_UID,
      actorRole: 'student',
      targetType: 'item',
      targetId: 'fallbackThree',
      summary: 'Fake return before status changed.',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: item author atomically deletes item + writes deterministic item_deleted audit log
  const atomicDeleteBatch = writeBatch(finderDb);
  for (const mediaId of ['full', 'full_1', 'full_2']) {
    atomicDeleteBatch.delete(doc(finderDb, `items/fallbackThree/media/${mediaId}`));
  }
  atomicDeleteBatch.delete(doc(finderDb, 'items/fallbackThree'));
  atomicDeleteBatch.set(doc(finderDb, 'auditLogs/item_deleted_fallbackThree'), {
    action: 'item_deleted',
    actorId: FINDER_UID,
    actorRole: 'student',
    targetType: 'item',
    targetId: 'fallbackThree',
    summary: 'Deleted item notice "Three Photo Watch".',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(atomicDeleteBatch.commit());
});

test('multi-claim pendingClaimCount keeps item claim_requested when one of two pending claims withdraws', async () => {
  const claimAId = `multiClaimItem_${CLAIMANT_UID}`;
  const claimBId = `multiClaimItem_${INTRUDER_UID}`;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/multiClaimItem'), {
      title: 'Black Earbuds',
      type: 'found',
      category: 'phone_tech',
      description: 'Found in Block A.',
      location: 'Block A',
      status: 'claim_requested',
      pendingClaimCount: 2,
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimAId}`), {
      itemId: 'multiClaimItem',
      itemTitle: 'Black Earbuds',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      status: 'pending',
      resubmitted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, `items/multiClaimItem/privateClaims/${claimAId}`), {
      itemId: 'multiClaimItem',
      claimId: claimAId,
      claimantId: CLAIMANT_UID,
      claimantName: 'Claimant A',
      claimantEmail: CLAIMANT_EMAIL,
      submittedAnswer: 'Sticker inside case',
      createdAt: new Date(),
    });
    await setDoc(doc(adminDb, `claims/${claimBId}`), {
      itemId: 'multiClaimItem',
      itemTitle: 'Black Earbuds',
      claimantId: INTRUDER_UID,
      finderId: FINDER_UID,
      status: 'pending',
      resubmitted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  const claimantADb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();

  // Denied: withdrawing 1 of 2 pending claims cannot prematurely flip item back to 'open'
  const badWithdraw = writeBatch(claimantADb);
  badWithdraw.delete(doc(claimantADb, `items/multiClaimItem/privateClaims/${claimAId}`));
  badWithdraw.delete(doc(claimantADb, `claims/${claimAId}`));
  badWithdraw.update(doc(claimantADb, 'items/multiClaimItem'), {
    status: 'open',
    pendingClaimCount: 0,
    updatedAt: serverTimestamp(),
  });
  await assertFails(badWithdraw.commit());

  // Allowed: withdrawing 1 of 2 pending claims decrements pendingClaimCount to 1 and keeps 'claim_requested'
  const goodWithdraw = writeBatch(claimantADb);
  goodWithdraw.delete(doc(claimantADb, `items/multiClaimItem/privateClaims/${claimAId}`));
  goodWithdraw.delete(doc(claimantADb, `claims/${claimAId}`));
  goodWithdraw.update(doc(claimantADb, 'items/multiClaimItem'), {
    status: 'claim_requested',
    pendingClaimCount: 1,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(goodWithdraw.commit());
});






test('HIGH #2 & #3: blocks pendingClaimCount deleteField bypass and locks owner delete on desk-custody or returned items', async () => {
  const claimId = `bypassItem_${CLAIMANT_UID}`;
  const now = new Date();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/bypassItem'), {
      title: 'Blue Power Bank',
      type: 'found',
      category: 'power_bank',
      description: 'Found near Block B.',
      location: 'Block B',
      status: 'claim_requested',
      pendingClaimCount: 1,
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/openNoCount'), {
      title: 'Grey Notebook',
      type: 'found',
      category: 'books_notes',
      description: 'Found in library.',
      location: 'Nile Main Library',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskCustodyItem'), {
      title: 'Desk Held Watch',
      type: 'found',
      category: 'glasses_watch',
      description: 'At Main Gate.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskCustodyItem/private/details'), {
      itemId: 'deskCustodyItem',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskCustodyItem/secrets/verification'), {
      itemId: 'deskCustodyItem',
      authorId: FINDER_UID,
      expectedAnswer: 'Scratch on clasp',
      createdAt: now,
    });
    await setDoc(doc(adminDb, 'publicPreviews/deskCustodyItem'), {
      itemId: 'deskCustodyItem',
      type: 'found',
      category: 'glasses_watch',
      title: 'Desk Held Watch',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/returnedLost'), {
      title: 'Returned Bottle',
      type: 'lost',
      category: 'water_bottle',
      description: 'Already returned.',
      location: 'Block A',
      status: 'returned',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();

  // Denied: deleting pendingClaimCount via deleteField() during claim submission
  const deleteBypass = writeBatch(claimantDb);
  deleteBypass.set(doc(claimantDb, `claims/${claimId}`), {
    itemId: 'bypassItem',
    itemTitle: 'Blue Power Bank',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    holdingLocation: 'finder_holding',
    status: 'pending',
    resubmitted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  deleteBypass.set(doc(claimantDb, `items/bypassItem/privateClaims/${claimId}`), {
    itemId: 'bypassItem',
    claimId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Claimant',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: 'Anker logo',
    createdAt: serverTimestamp(),
  });
  deleteBypass.update(doc(claimantDb, 'items/bypassItem'), {
    status: 'claim_requested',
    pendingClaimCount: deleteField(),
    updatedAt: serverTimestamp(),
  });
  await assertFails(deleteBypass.commit());

  // Denied: setting pendingClaimCount: 2 when absent on an 'open' item
  const jumpCountId = `openNoCount_${CLAIMANT_UID}`;
  const jumpCount = writeBatch(claimantDb);
  jumpCount.set(doc(claimantDb, `claims/${jumpCountId}`), {
    itemId: 'openNoCount',
    itemTitle: 'Grey Notebook',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    holdingLocation: 'finder_holding',
    status: 'pending',
    resubmitted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  jumpCount.set(doc(claimantDb, `items/openNoCount/privateClaims/${jumpCountId}`), {
    itemId: 'openNoCount',
    claimId: jumpCountId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Claimant',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: 'Blue cover',
    createdAt: serverTimestamp(),
  });
  jumpCount.update(doc(claimantDb, 'items/openNoCount'), {
    status: 'claim_requested',
    pendingClaimCount: 2,
    updatedAt: serverTimestamp(),
  });
  await assertFails(jumpCount.commit());

  // Denied: owner cannot delete desk-custody item, its subdocs, publicPreview, or returned lost item
  await assertFails(deleteDoc(doc(finderDb, 'items/deskCustodyItem')));
  await assertFails(deleteDoc(doc(finderDb, 'items/deskCustodyItem/private/details')));
  await assertFails(deleteDoc(doc(finderDb, 'items/deskCustodyItem/secrets/verification')));
  await assertFails(deleteDoc(doc(finderDb, 'publicPreviews/deskCustodyItem')));
  await assertFails(deleteDoc(doc(finderDb, 'items/returnedLost')));

  // Allowed: admin can still delete desk-custody and returned items
  await assertSucceeds(deleteDoc(doc(masterDb, 'items/deskCustodyItem')));
  await assertSucceeds(deleteDoc(doc(masterDb, 'items/returnedLost')));
});

test('HIGH #4 & MED #14: scopes security reads to desk custody and blocks approved claimant email read on desk items', async () => {
  const SEC_UID = 'securityScope01';
  const SEC_EMAIL = 'scope.security@nileuniversity.edu.ng';
  const deskClaimId = `deskScoped_${CLAIMANT_UID}`;
  const peerClaimId = `peerScoped_${CLAIMANT_UID}`;
  const now = new Date();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `roles/${SEC_UID}`), {
      email: SEC_EMAIL,
      role: 'security',
      assignedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskScoped'), {
      title: 'Desk Umbrella',
      type: 'found',
      category: 'umbrella',
      description: 'At Library Desk.',
      location: 'Nile Main Library',
      status: 'verified',
      holdingLocation: 'library_desk',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskScoped/private/details'), {
      itemId: 'deskScoped',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt: now,
    });
    await setDoc(doc(adminDb, `items/deskScoped/privateClaims/${deskClaimId}`), {
      itemId: 'deskScoped',
      claimId: deskClaimId,
      claimantId: CLAIMANT_UID,
      claimantName: 'Claimant',
      claimantEmail: CLAIMANT_EMAIL,
      submittedAnswer: 'Wooden handle',
      createdAt: now,
    });
    await setDoc(doc(adminDb, `claims/${deskClaimId}`), {
      itemId: 'deskScoped',
      itemTitle: 'Desk Umbrella',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      holdingLocation: 'library_desk',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/peerScoped'), {
      title: 'Peer Earbuds',
      type: 'found',
      category: 'earbuds_audio',
      description: 'Held by finder.',
      location: 'Block C',
      status: 'verified',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/peerScoped/private/details'), {
      itemId: 'peerScoped',
      authorId: FINDER_UID,
      authorName: 'Finder',
      authorEmail: FINDER_EMAIL,
      createdAt: now,
    });
    await setDoc(doc(adminDb, `items/peerScoped/privateClaims/${peerClaimId}`), {
      itemId: 'peerScoped',
      claimId: peerClaimId,
      claimantId: CLAIMANT_UID,
      claimantName: 'Claimant',
      claimantEmail: CLAIMANT_EMAIL,
      submittedAnswer: 'Red case',
      createdAt: now,
    });
    await setDoc(doc(adminDb, `claims/${peerClaimId}`), {
      itemId: 'peerScoped',
      itemTitle: 'Peer Earbuds',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      holdingLocation: 'finder_holding',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
    });
  });

  const secDb = testEnv.authenticatedContext(SEC_UID, verifiedToken(SEC_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();

  // Allowed: security reads desk-custody private/details, privateClaims, claim get, and desk-filtered claims list
  await assertSucceeds(getDoc(doc(secDb, 'items/deskScoped/private/details')));
  await assertSucceeds(getDoc(doc(secDb, `items/deskScoped/privateClaims/${deskClaimId}`)));
  await assertSucceeds(getDoc(doc(secDb, `claims/${deskClaimId}`)));
  await assertSucceeds(
    getDocs(
      query(
        collection(secDb, 'claims'),
        where('holdingLocation', 'in', ['security_main_gate', 'student_affairs_office', 'faculty_officer', 'library_desk']),
        orderBy('createdAt', 'desc'),
        limit(20)
      )
    )
  );

  // Denied: security CANNOT read finder_holding private/details, privateClaims, claim get, or unfiltered claims list
  await assertFails(getDoc(doc(secDb, 'items/peerScoped/private/details')));
  await assertFails(getDoc(doc(secDb, `items/peerScoped/privateClaims/${peerClaimId}`)));
  await assertFails(getDoc(doc(secDb, `claims/${peerClaimId}`)));
  await assertFails(getDocs(query(collection(secDb, 'claims'), orderBy('createdAt', 'desc'), limit(20))));

  // MED #14: approved claimant CANNOT read finder email on desk-custody item, CAN on finder_holding
  await assertFails(getDoc(doc(claimantDb, 'items/deskScoped/private/details')));
  await assertSucceeds(getDoc(doc(claimantDb, 'items/peerScoped/private/details')));
});

test('MED #9, #10, #13, LOW #21 & #22: URL pinning, preview spam, PII checks, notif cooldown, and closed message delete lock', async () => {
  const now = new Date();
  const oldTime = new Date(now.getTime() - 60_000);
  const claimId = `closedMsgItem_${CLAIMANT_UID}`;

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'items/legacyUrlItem'), {
      title: 'Legacy Photo Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'Legacy Storage URL format.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2FlegacyUrlItem%2Fphoto.jpg?alt=media&token=legacy1',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'publicPreviews/legacyUrlItem'), {
      itemId: 'legacyUrlItem',
      type: 'found',
      category: 'bag_backpack',
      title: 'Legacy Photo Bag',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/closedMsgItem'), {
      title: 'Returned Keys',
      type: 'found',
      category: 'keys',
      description: 'Handover completed.',
      location: 'Block B',
      status: 'returned',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, `claims/${claimId}`), {
      itemId: 'closedMsgItem',
      itemTitle: 'Returned Keys',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      holdingLocation: 'finder_holding',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, `claims/${claimId}/messages/m1`), {
      senderId: CLAIMANT_UID,
      senderRole: 'Claimant',
      text: 'Thank you, picked up!',
      createdAt: now,
    });
    await setDoc(doc(adminDb, 'items/activeNotifItem'), {
      title: 'Silver Wallet',
      type: 'found',
      category: 'wallet_cards',
      description: 'Found near hall.',
      location: 'Block C',
      status: 'claim_requested',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: oldTime,
      updatedAt: oldTime,
    });
    await setDoc(doc(adminDb, `claims/activeNotifItem_${CLAIMANT_UID}`), {
      itemId: 'activeNotifItem',
      itemTitle: 'Silver Wallet',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      holdingLocation: 'finder_holding',
      status: 'pending',
      createdAt: oldTime,
      updatedAt: oldTime,
    });
    await setDoc(doc(adminDb, `notifications/claim_received_activeNotifItem_${CLAIMANT_UID}`), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'claim_received',
      title: 'New claim on your item',
      message: 'A new ownership claim was filed for your item.',
      read: true,
      itemId: 'activeNotifItem',
      claimId: `activeNotifItem_${CLAIMANT_UID}`,
      createdAt: now,
    });
    await setDoc(doc(adminDb, 'items/idCardDesk'), {
      title: 'A student ID card was found',
      type: 'found',
      category: 'student_id',
      description: 'Handed to desk.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      isSensitiveId: true,
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const claimantDb = testEnv.authenticatedContext(CLAIMANT_UID, verifiedToken(CLAIMANT_EMAIL)).firestore();
  const intruderDb = testEnv.authenticatedContext(INTRUDER_UID, verifiedToken(INTRUDER_EMAIL)).firestore();

  // MED #9: cross-user path, traversal, and HTML-injection chars rejected; unchanged legacy URL editable
  await assertFails(
    setDoc(doc(finderDb, 'items/crossUserPhoto'), {
      title: 'Cross User Photo',
      type: 'found',
      category: 'other',
      description: 'Spoofing intruder folder.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${INTRUDER_UID}%2FcrossUserPhoto%2Fphoto.jpg?alt=media`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/traversalPhoto'), {
      title: 'Traversal Photo',
      type: 'found',
      category: 'other',
      description: 'Trying path traversal.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${FINDER_UID}%2FtraversalPhoto%2F..%2Fphoto.jpg?alt=media`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(finderDb, 'items/webpPhotoOk'), {
      title: 'WebP Backpack',
      type: 'found',
      category: 'bag_backpack',
      description: 'Uploaded as WebP.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F${FINDER_UID}%2FwebpPhotoOk%2Fphoto.webp?alt=media&token=webp-1`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/legacyUrlItem'), {
      description: 'Updated description keeping legacy photo URL.',
      updatedAt: serverTimestamp(),
    })
  );

  // MED #10: non-owner no-op status sync spam denied
  await assertFails(
    updateDoc(doc(intruderDb, 'publicPreviews/legacyUrlItem'), {
      status: 'open',
      updatedAt: serverTimestamp(),
    })
  );

  // MED #13: PII '@' in title/location/publicPreviews and non-generic found student_id title denied on items & claims
  await assertFails(
    setDoc(doc(finderDb, 'items/piiTitleItem'), {
      title: 'Contact john@nileuniversity.edu.ng',
      type: 'found',
      category: 'other',
      description: 'Email in title.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(finderDb, 'publicPreviews/legacyUrlItem'), {
      title: 'Email john@nileuniversity.edu.ng',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/badIdTitle'), {
      title: 'ID Card for John Doe',
      type: 'found',
      category: 'student_id',
      description: 'Handed to desk.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      isSensitiveId: true,
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  const badIdClaimId = `idCardDesk_${CLAIMANT_UID}`;
  const badIdClaim = writeBatch(claimantDb);
  badIdClaim.set(doc(claimantDb, `claims/${badIdClaimId}`), {
    itemId: 'idCardDesk',
    itemTitle: 'John Doe ID Card',
    claimantId: CLAIMANT_UID,
    finderId: FINDER_UID,
    holdingLocation: 'security_main_gate',
    status: 'pending',
    resubmitted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  badIdClaim.set(doc(claimantDb, `items/idCardDesk/privateClaims/${badIdClaimId}`), {
    itemId: 'idCardDesk',
    claimId: badIdClaimId,
    claimantId: CLAIMANT_UID,
    claimantName: 'Claimant',
    claimantEmail: CLAIMANT_EMAIL,
    submittedAnswer: '2024001',
    createdAt: serverTimestamp(),
  });
  badIdClaim.update(doc(claimantDb, 'items/idCardDesk'), {
    status: 'claim_requested',
    updatedAt: serverTimestamp(),
  });
  await assertFails(badIdClaim.commit());

  // LOW #21: immediate read: true -> false re-bump denied within 30s cooldown
  await assertFails(
    updateDoc(doc(claimantDb, `notifications/claim_received_activeNotifItem_${CLAIMANT_UID}`), {
      recipientUid: FINDER_UID,
      fromUid: CLAIMANT_UID,
      type: 'claim_received',
      title: 'New claim on your item',
      message: 'A new ownership claim was filed for your item.',
      read: false,
      itemId: 'activeNotifItem',
      claimId: `activeNotifItem_${CLAIMANT_UID}`,
      createdAt: serverTimestamp(),
    })
  );

  // LOW #22: message sender cannot self-delete on a returned item
  await assertFails(deleteDoc(doc(claimantDb, `claims/${claimId}/messages/m1`)));
});

test('Officer Rapid Intake Desk, private/intake isolation, direct handover, auditLogs hardening, and /stats/campus', async () => {
  const SEC_UID = 'securityIntake01';
  const SEC_EMAIL = 'intake.security@nileuniversity.edu.ng';
  const now = new Date();

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `roles/${SEC_UID}`), {
      email: SEC_EMAIL,
      role: 'security',
      assignedAt: now,
    });
    await setDoc(doc(adminDb, 'items/openDeskForHandover'), {
      title: 'Blue Water Bottle',
      type: 'found',
      category: 'water_bottle',
      description: 'Walk-in bottle at Main Gate.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      refCode: 'NF-2026-0042',
      intakeChannel: 'desk_walkin',
      brand: 'Contigo',
      color: 'Blue',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/firstRejectItem'), {
      title: 'Umbrella Desk',
      type: 'found',
      category: 'umbrella',
      description: 'Black umbrella.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, `claims/firstRejectItem_${CLAIMANT_UID}`), {
      itemId: 'firstRejectItem',
      itemTitle: 'Umbrella Desk',
      claimantId: CLAIMANT_UID,
      finderId: FINDER_UID,
      holdingLocation: 'finder_holding',
      status: 'rejected',
      resubmitted: false,
      createdAt: now,
      updatedAt: now,
    });
  });

  const secDb = testEnv.authenticatedContext(SEC_UID, verifiedToken(SEC_EMAIL)).firestore();
  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();

  // Denied: student cannot spoof intakeChannel or store shelfBin on /items
  await assertFails(
    setDoc(doc(finderDb, 'items/spoofIntake'), {
      title: 'Spoofed Walk-in',
      type: 'found',
      category: 'wallet_cards',
      description: 'Trying walk-in channel.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      intakeChannel: 'desk_walkin',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(secDb, 'items/shelfBinLeak'), {
      title: 'Bottle with Bin Leak',
      type: 'found',
      category: 'water_bottle',
      description: 'Shelf bin must not live on items.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      shelfBin: 'Shelf A-2',
      authorId: SEC_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Allowed: officer atomically logs walk-in item + private/intake + item_logged auditLog
  const intakeBatch = writeBatch(secDb);
  intakeBatch.set(doc(secDb, 'items/walkIn1'), {
    title: 'Casio Glasses Case',
    type: 'found',
    category: 'glasses_watch',
    description: 'Turned in by student at Main Gate.',
    location: 'Main Campus Gate',
    status: 'open',
    holdingLocation: 'security_main_gate',
    custodyStatus: 'confirmed',
    refCode: 'NF-2026-0099',
    intakeChannel: 'desk_walkin',
    brand: 'Ray-Ban',
    color: 'Black',
    authorId: SEC_UID,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  intakeBatch.set(doc(secDb, 'items/walkIn1/private/intake'), {
    loggedByUid: SEC_UID,
    shelfBin: 'Shelf B-1',
    intakeAt: serverTimestamp(),
    finderName: 'Walk-in Student',
    finderContact: '08000000000',
    finderAnonymous: false,
    staffNotes: 'Checked casing.',
    updatedAt: serverTimestamp(),
  });
  intakeBatch.set(doc(secDb, 'auditLogs/item_logged_walkIn1'), {
    action: 'item_logged',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'walkIn1',
    summary: 'Logged walk-in found glasses case at Main Gate.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(intakeBatch.commit());

  // Denied: students cannot read private/intake; security cannot overwrite loggedByUid or delete private/intake
  await assertFails(getDoc(doc(finderDb, 'items/walkIn1/private/intake')));
  await assertFails(
    updateDoc(doc(secDb, 'items/walkIn1/private/intake'), {
      loggedByUid: FINDER_UID,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(secDb, 'items/walkIn1/private/intake')));

  // Denied: security cannot jump open -> verified without claim, log item_deleted, or forge CSV formula summary
  await assertFails(
    updateDoc(doc(secDb, 'items/openDeskForHandover'), {
      status: 'verified',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(secDb, 'auditLogs/item_deleted_openDeskForHandover'), {
      action: 'item_deleted',
      actorId: SEC_UID,
      actorRole: 'security',
      targetType: 'item',
      targetId: 'openDeskForHandover',
      summary: 'Unauthorized delete log attempt.',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, `auditLogs/claim_rejected_firstRejectItem_${CLAIMANT_UID}_2`), {
      action: 'claim_rejected',
      actorId: FINDER_UID,
      actorRole: 'student',
      targetType: 'claim',
      targetId: `firstRejectItem_${CLAIMANT_UID}`,
      summary: 'Tried _2 log without resubmission.',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(masterDb, 'auditLogs/items_expired_formula'), {
      action: 'items_expired',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'batch_2026_12_31',
      summary: '=CMD("calc")',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(masterDb, 'auditLogs/items_expired_batch_1'), {
      action: 'items_expired',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'batch_2026_12_31',
      summary: 'Expired 12 stale notices past 60 days.',
      createdAt: serverTimestamp(),
    })
  );

  // Allowed: security safe metadata edit + atomic item_edited audit log
  const editBatch = writeBatch(secDb);
  editBatch.update(doc(secDb, 'items/openDeskForHandover'), {
    color: 'Navy Blue',
    refCode: 'NF-2026-0043',
    updatedAt: serverTimestamp(),
  });
  editBatch.set(doc(secDb, 'auditLogs/item_edited_openDeskForHandover_1'), {
    action: 'item_edited',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'openDeskForHandover',
    summary: 'Corrected bottle color and ref tag.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(editBatch.commit());

  // Allowed: security direct desk handover (open -> returned + direct_handover audit log + private/intake receipt)
  const handoverBatch = writeBatch(secDb);
  handoverBatch.update(doc(secDb, 'items/openDeskForHandover'), {
    status: 'returned',
    updatedAt: serverTimestamp(),
  });
  handoverBatch.set(doc(secDb, 'items/openDeskForHandover/private/intake'), {
    loggedByUid: SEC_UID,
    handoverMethod: 'student_id',
    collectorName: 'Verified Owner',
    collectorIdRef: 'ID-CHECKED',
    handedOverByUid: SEC_UID,
    handedOverAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  handoverBatch.set(doc(secDb, 'auditLogs/direct_handover_openDeskForHandover'), {
    action: 'direct_handover',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'openDeskForHandover',
    summary: 'Direct desk handover verified via student ID.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(handoverBatch.commit());

  // Denied: security unfiltered auditLogs list (must exclude role_changed)
  await assertFails(getDocs(query(collection(secDb, 'auditLogs'), orderBy('createdAt', 'desc'), limit(20))));
  await assertSucceeds(
    getDocs(
      query(
        collection(secDb, 'auditLogs'),
        where('action', 'in', [
          'custody_confirmed',
          'claim_approved',
          'claim_rejected',
          'item_returned',
          'item_deleted',
          'item_logged',
          'item_edited',
          'items_expired',
          'direct_handover',
        ]),
        orderBy('createdAt', 'desc'),
        limit(20)
      )
    )
  );

  // /stats/campus: admin writes, staff reads, student denied
  await assertSucceeds(
    setDoc(doc(masterDb, 'stats/campus'), {
      totalItems: 10,
      totalFound: 6,
      foundReturned: 2,
      totalReturned: 3,
      custodyCount: 4,
      awaitingCustodyCount: 1,
      pendingClaimsCount: 2,
      updatedAt: serverTimestamp(),
      updatedByUid: MASTER_UID,
    })
  );
  await assertSucceeds(getDoc(doc(secDb, 'stats/campus')));
  await assertFails(getDoc(doc(finderDb, 'stats/campus')));
  await assertFails(
    setDoc(doc(secDb, 'stats/campus'), {
      totalItems: 99,
      totalFound: 6,
      foundReturned: 2,
      totalReturned: 3,
      custodyCount: 4,
      awaitingCustodyCount: 1,
      pendingClaimsCount: 2,
      updatedAt: serverTimestamp(),
      updatedByUid: SEC_UID,
    })
  );
});

test('M1-R regressions: multiline RE2 (?s) bans, pendingClaimCount deleteField on transitions, custody_confirmed ID, direct_handover pre-state/custody/replay, and mixed-dot Storage traversal', async () => {
  const SEC_UID = 'securityM1r01';
  const SEC_EMAIL = 'm1r.security@nileuniversity.edu.ng';
  const now = new Date();
  const baseBucket = 'https://firebasestorage.googleapis.com/v0/b/kempt-coyote-nc70r.firebasestorage.app/o/items%2F';

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `roles/${SEC_UID}`), {
      email: SEC_EMAIL,
      role: 'security',
      assignedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskClaimReqCount'), {
      title: 'Desk Calculator',
      type: 'found',
      category: 'calculator',
      description: 'At Main Gate.',
      location: 'Main Campus Gate',
      status: 'claim_requested',
      pendingClaimCount: 2,
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskVerifiedCount'), {
      title: 'Desk Keys',
      type: 'found',
      category: 'keys',
      description: 'Verified desk item.',
      location: 'Main Campus Gate',
      status: 'verified',
      pendingClaimCount: 1,
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/peerClaimReqCount'), {
      title: 'Peer Charger',
      type: 'found',
      category: 'power_bank',
      description: 'Held by finder.',
      location: 'Block C',
      status: 'claim_requested',
      pendingClaimCount: 2,
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/peerVerifiedCount'), {
      title: 'Peer Bottle',
      type: 'found',
      category: 'water_bottle',
      description: 'Verified peer item.',
      location: 'Block C',
      status: 'verified',
      pendingClaimCount: 1,
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskConfirmTarget'), {
      title: 'Desk Glasses',
      type: 'found',
      category: 'glasses_watch',
      description: 'Awaiting drop-off.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskAwaitingHandover'), {
      title: 'Desk Umbrella',
      type: 'found',
      category: 'umbrella',
      description: 'Awaiting physical check-in.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'awaiting_dropoff',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskVerifiedNoDirect'), {
      title: 'Desk Earbuds',
      type: 'found',
      category: 'earbuds_audio',
      description: 'Already verified.',
      location: 'Main Campus Gate',
      status: 'verified',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskAlreadyReturned'), {
      title: 'Desk Book',
      type: 'found',
      category: 'books_notes',
      description: 'Already returned.',
      location: 'Main Campus Gate',
      status: 'returned',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/deskReopenedAfterDirect'), {
      title: 'Desk Reopened Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'Reopened by admin after prior direct handover.',
      location: 'Main Campus Gate',
      status: 'open',
      holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed',
      authorId: SEC_UID,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'auditLogs/direct_handover_deskReopenedAfterDirect'), {
      action: 'direct_handover',
      actorId: SEC_UID,
      actorRole: 'security',
      targetType: 'item',
      targetId: 'deskReopenedAfterDirect',
      summary: 'Prior direct handover log.',
      createdAt: now,
    });
    await setDoc(doc(adminDb, 'items/legacyMixedDot'), {
      title: 'Legacy Photo Item',
      type: 'found',
      category: 'other',
      description: 'Legacy record with mixed dot traversal.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `${baseBucket}foo.%2ebar.jpg?alt=media`,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(adminDb, 'items/legacyMixedDotRev'), {
      title: 'Legacy Photo Item Rev',
      type: 'found',
      category: 'other',
      description: 'Legacy record with reverse mixed dot traversal.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `${baseBucket}foo%2e.bar.jpg?alt=media`,
      createdAt: now,
      updatedAt: now,
    });
  });

  const finderDb = testEnv.authenticatedContext(FINDER_UID, verifiedToken(FINDER_EMAIL)).firestore();
  const secDb = testEnv.authenticatedContext(SEC_UID, verifiedToken(SEC_EMAIL)).firestore();
  const masterDb = testEnv.authenticatedContext(MASTER_UID, verifiedToken(MASTER_EMAIL)).firestore();

  // Finding 1: multiline email and '@' bypasses rejected; "Left @ Block C" still allowed
  await assertFails(
    setDoc(doc(finderDb, 'items/multilineEmailDesc'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'Dropped near hostel\nCall me: victim@example.com',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/multilineAtTitle'), {
      title: 'Blue Bag\nalice@example.com',
      type: 'found',
      category: 'bag_backpack',
      description: 'No email here.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/multilineAtLoc'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'No email here.',
      location: 'Block A\n@room',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/multilineAtBrand'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'No email here.',
      location: 'Block A',
      brand: 'Nike\n@shop',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/multilineAtColor'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'No email here.',
      location: 'Block A',
      color: 'Black\n@tag',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(finderDb, 'items/legitAtDescription'), {
      title: 'Blue Bag',
      type: 'found',
      category: 'bag_backpack',
      description: 'Left @ Block C',
      location: 'Block C',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(masterDb, 'auditLogs/items_expired_multiline_formula'), {
      action: 'items_expired',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'batch_nl_1',
      summary: '=CMD|calc\nsecond line',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(masterDb, 'auditLogs/items_expired_leading_nl'), {
      action: 'items_expired',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'batch_nl_2',
      summary: '\n=CMD|calc',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(masterDb, 'auditLogs/items_expired_multiline_at'), {
      action: 'items_expired',
      actorId: MASTER_UID,
      actorRole: 'admin',
      targetType: 'item',
      targetId: 'batch_nl_3',
      summary: 'Expired batch\nowner@nileuniversity.edu.ng',
      createdAt: serverTimestamp(),
    })
  );

  // Finding 2: pendingClaimCount deleteField() bypass blocked on Security & owner status transitions
  await assertFails(
    updateDoc(doc(secDb, 'items/deskClaimReqCount'), {
      status: 'verified',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(secDb, 'items/deskClaimReqCount'), {
      status: 'open',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  const badDirectDeleteCount = writeBatch(secDb);
  badDirectDeleteCount.update(doc(secDb, 'items/deskClaimReqCount'), {
    status: 'returned',
    pendingClaimCount: deleteField(),
    updatedAt: serverTimestamp(),
  });
  badDirectDeleteCount.set(doc(secDb, 'auditLogs/direct_handover_deskClaimReqCount'), {
    action: 'direct_handover',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'deskClaimReqCount',
    summary: 'Tried deleting pendingClaimCount on direct handover.',
    createdAt: serverTimestamp(),
  });
  await assertFails(badDirectDeleteCount.commit());

  const okDirectZeroCount = writeBatch(secDb);
  okDirectZeroCount.update(doc(secDb, 'items/deskClaimReqCount'), {
    status: 'returned',
    pendingClaimCount: 0,
    updatedAt: serverTimestamp(),
  });
  okDirectZeroCount.set(doc(secDb, 'auditLogs/direct_handover_deskClaimReqCount'), {
    action: 'direct_handover',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'deskClaimReqCount',
    summary: 'Direct desk handover with pendingClaimCount zeroed.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(okDirectZeroCount.commit());

  await assertFails(
    updateDoc(doc(secDb, 'items/deskVerifiedCount'), {
      status: 'returned',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(secDb, 'items/deskVerifiedCount'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );

  await assertFails(
    updateDoc(doc(finderDb, 'items/peerClaimReqCount'), {
      status: 'verified',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(finderDb, 'items/peerClaimReqCount'), {
      status: 'open',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/peerClaimReqCount'), {
      status: 'verified',
      pendingClaimCount: 0,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(finderDb, 'items/peerVerifiedCount'), {
      status: 'returned',
      pendingClaimCount: deleteField(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(finderDb, 'items/peerVerifiedCount'), {
      status: 'returned',
      pendingClaimCount: 0,
      updatedAt: serverTimestamp(),
    })
  );

  // Finding 3: deterministic custody_confirmed logId & direct_handover pre-state / custodyStatus / replay checks
  await assertSucceeds(
    updateDoc(doc(secDb, 'items/deskConfirmTarget'), {
      custodyStatus: 'confirmed',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(secDb, 'auditLogs/custody_confirmed_random_1'), {
      action: 'custody_confirmed',
      actorId: SEC_UID,
      actorRole: 'security',
      targetType: 'item',
      targetId: 'deskConfirmTarget',
      summary: 'Non-deterministic custody log ID must fail.',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(secDb, 'auditLogs/custody_confirmed_deskConfirmTarget'), {
      action: 'custody_confirmed',
      actorId: SEC_UID,
      actorRole: 'security',
      targetType: 'item',
      targetId: 'deskConfirmTarget',
      summary: 'Confirmed physical custody at Main Gate.',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(secDb, 'auditLogs/custody_confirmed_deskConfirmTarget'), {
      action: 'custody_confirmed',
      actorId: SEC_UID,
      actorRole: 'security',
      targetType: 'item',
      targetId: 'deskConfirmTarget',
      summary: 'Duplicate custody log must fail.',
      createdAt: serverTimestamp(),
    })
  );

  const badPreStateVerified = writeBatch(masterDb);
  badPreStateVerified.update(doc(masterDb, 'items/deskVerifiedNoDirect'), {
    status: 'returned',
    updatedAt: serverTimestamp(),
  });
  badPreStateVerified.set(doc(masterDb, 'auditLogs/direct_handover_deskVerifiedNoDirect'), {
    action: 'direct_handover',
    actorId: MASTER_UID,
    actorRole: 'admin',
    targetType: 'item',
    targetId: 'deskVerifiedNoDirect',
    summary: 'Cannot direct_handover a verified item.',
    createdAt: serverTimestamp(),
  });
  await assertFails(badPreStateVerified.commit());

  const badPreStateReturned = writeBatch(masterDb);
  badPreStateReturned.update(doc(masterDb, 'items/deskAlreadyReturned'), {
    status: 'returned',
    updatedAt: serverTimestamp(),
  });
  badPreStateReturned.set(doc(masterDb, 'auditLogs/direct_handover_deskAlreadyReturned'), {
    action: 'direct_handover',
    actorId: MASTER_UID,
    actorRole: 'admin',
    targetType: 'item',
    targetId: 'deskAlreadyReturned',
    summary: 'Cannot direct_handover an already-returned item.',
    createdAt: serverTimestamp(),
  });
  await assertFails(badPreStateReturned.commit());

  const badAwaitingDirect = writeBatch(secDb);
  badAwaitingDirect.update(doc(secDb, 'items/deskAwaitingHandover'), {
    status: 'returned',
    updatedAt: serverTimestamp(),
  });
  badAwaitingDirect.set(doc(secDb, 'auditLogs/direct_handover_deskAwaitingHandover'), {
    action: 'direct_handover',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'deskAwaitingHandover',
    summary: 'Missing custodyStatus confirmed.',
    createdAt: serverTimestamp(),
  });
  await assertFails(badAwaitingDirect.commit());

  const okAwaitingDirect = writeBatch(secDb);
  okAwaitingDirect.update(doc(secDb, 'items/deskAwaitingHandover'), {
    status: 'returned',
    custodyStatus: 'confirmed',
    updatedAt: serverTimestamp(),
  });
  okAwaitingDirect.set(doc(secDb, 'auditLogs/direct_handover_deskAwaitingHandover'), {
    action: 'direct_handover',
    actorId: SEC_UID,
    actorRole: 'security',
    targetType: 'item',
    targetId: 'deskAwaitingHandover',
    summary: 'Confirmed custody and handed over umbrella.',
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(okAwaitingDirect.commit());

  await assertFails(
    updateDoc(doc(secDb, 'items/deskReopenedAfterDirect'), {
      status: 'returned',
      updatedAt: serverTimestamp(),
    })
  );

  // Finding 5: legacy Storage URL mixed dot traversal (.%2e and %2e.) rejected
  await assertFails(
    updateDoc(doc(finderDb, 'items/legacyMixedDot'), {
      description: 'Should fail mixed dot check.',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(finderDb, 'items/legacyMixedDotRev'), {
      description: 'Should fail reverse mixed dot check.',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(finderDb, 'items/newMixedDotUrl'), {
      title: 'Traversal Attempt',
      type: 'found',
      category: 'other',
      description: 'Bad URL.',
      location: 'Block A',
      status: 'open',
      holdingLocation: 'finder_holding',
      authorId: FINDER_UID,
      imageUrl: `${baseBucket}${FINDER_UID}%2FnewMixedDotUrl%2Fphoto.%2e.jpg?alt=media`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});
