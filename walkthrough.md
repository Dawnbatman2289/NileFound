# Security Summary

A full security and reliability audit of NileFound tightened Firestore authorization rules, fixed client-side session and custody/expiry edge cases, aligned composite indexes with live dashboard queries, and verified the production build and live mobile/desktop flows.

**Reviewed Files**

- `firestore.rules`
- `firestore.indexes.json`
- `src/types/index.ts`
- `src/utils/admin.ts`
- `src/services/firestore/helpers.ts`
- `src/services/firestore/items.ts`
- `src/services/notificationService.ts`
- `src/hooks/useAuthSession.ts`
- `src/hooks/useItemsFeed.ts`
- `src/hooks/useClaims.ts`
- `src/routes/AppRoutes.tsx`
- `src/components/ReportModal.tsx`
- `src/components/admin/ItemDetailModal.tsx`
- `src/utils/admin.test.ts`
- `__tests__/phase1.test.ts`
- `__tests__/firestore.rules.emulator.ts`

**Issues Resolved**

### Issues Resolved

1. **Over-permissive Item Owner and Claimant Status Transitions (`firestore.rules`)**
   - **Risk:** Reporters could directly alter `status` on desk-custody items or push `lost` items into `claim_requested` / `verified`, and a claimant with an existing rejected claim could flip an item to `claim_requested` without concurrently updating their claim back to `pending`.
   - **Fix:** Restricted owner `status` updates on `lost` items to `['open', 'returned', 'expired']`, restricted `found` item owner `status` updates to `finder_holding` items with valid state transitions (`verified -> returned`, `open|claim_requested -> open|verified|expired`), and required the paired `claims/${itemId}_${uid}` document in `getAfter` to have `status == 'pending'` and `updatedAt == request.time` whenever a claimant moves an item to `claim_requested`.

2. **Unpaired Claim Creation & Subcollection Path Flexibility (`firestore.rules`)**
   - **Risk:** `claims/{claimId}` creation did not enforce `getAfter(...items/${itemId}).status == 'claim_requested'` alongside a paired `privateClaims/{claimId}` write, `secrets/{secretId}` and `private/{docId}` allowed arbitrary document IDs instead of pinned IDs, and `private/details` / `privateClaims/{claimId}` did not bind `authorEmail` / `claimantEmail` to the verified Firebase Auth token email.
   - **Fix:** Enforced atomic pairing on `claims/{claimId}` creation (`getAfter` item status `claim_requested` plus `existsAfter` on `privateClaims/${claimId}`), pinned `secrets` to `secretId == 'verification'` and `private` to `docId == 'details'`, and required `authorEmail` and `claimantEmail` on create to match `request.auth.token.email` (or its lowercase form).

3. **Security Officer Moderation Scope on `finder_holding` Items (`src/services/firestore/items.ts`, `src/components/admin/ItemDetailModal.tsx`, `src/utils/admin.ts`)**
   - **Risk:** In `fetchItemPrivateDetails`, `Promise.all` rejected the whole load when a Security Officer inspected a `finder_holding` item (since `secrets/verification` read is intentionally denied to Security for student-held items), hiding reporter contact details and displaying Approve/Reject buttons that always fail rules.
   - **Fix:** Switched `fetchItemPrivateDetails` to `Promise.allSettled` ignoring only `permission-denied` on `secrets/verification`, introduced `canStaffModerateItem(isAdmin, holdingLocation)`, and gated Approve/Reject actions and verification answer disclosure in `ItemDetailModal` behind `canStaffModerateItem`.

4. **Read-Time Auto-Expiry Not Persisted & Overwriting Active Claims (`src/services/firestore/helpers.ts`, `src/hooks/useItemsFeed.ts`, `src/utils/admin.ts`, `src/types/index.ts`)**
   - **Risk:** `applyReadTimeExpiry` marked `claim_requested` items as `expired` after 60 days in memory while never persisting `expired` back to Firestore via Admin `Auto-Expire (>60d)` because items already appeared `'expired'` in client state.
   - **Fix:** Scoped `applyReadTimeExpiry` strictly to `status === 'open'`, tracked raw Firestore status via client-only `persistedStatus`, and added `findItemsNeedingExpiryPersistence` + `markItemsPersistedExpired` so Admin bulk expiry persists overdue `'open'` items to Firestore.

5. **Verified Sign-In Profile Sync & Test/Notification SSR Guard (`src/hooks/useAuthSession.ts`, `src/routes/AppRoutes.tsx`, `src/services/notificationService.ts`)**
   - **Risk:** `completeVerifiedSignIn` and `syncUserProfile` were not invoked immediately on login completion, and `notificationService.ts` accessed `localStorage` without guarding non-browser environments.
   - **Fix:** Added `completeVerifiedSignIn(user)` in `useAuthSession` and wired it into `LoginPage` `onLogin` in `AppRoutes.tsx`, and guarded `localStorage` access in `notificationService.ts`.

6. **Missing Composite Index & Mobile Report Modal Button Overlap (`firestore.indexes.json`, `src/components/ReportModal.tsx`, `src/routes/AppRoutes.tsx`)**
   - **Risk:** `fetchCampusAuditCounts` queried `(type, custodyStatus)` without a matching composite index, and on `390x844` mobile screens the floating `+ Report` button overlapped `ReportModal`.
   - **Fix:** Added `(type ASC, custodyStatus ASC)` on `items` to `firestore.indexes.json`, rendered `ReportModal` via `createPortal(..., document.body)`, and hid the floating `+ Report` button whenever any global modal is open.

### Safeguards Verified

- Verified `@nileuniversity.edu.ng` email-domain gating, `email_verified == true` checks, role privilege separation (`admin`, `security`, `staff`, `student`), and deterministic claim IDs across `firestore.rules`.
- Verified `NODE_ENV=production npm run build` strips `demoPersonas` and `mockItems` from `dist/assets/`.
- Verified `beforeSend` telemetry scrubbing, CSV formula injection protection, and Nigerian PII detection (matric numbers, local phone numbers, emails) via unit tests.
- Verified `firestore.rules` syntax and security-rule linting (`eslint firestore.rules public/sw.js`) and deployed updated rules to the Firebase project (`DeployRules` succeeded).

## PoC Verification

- **Unit, Component, & Rule-Static Tests (`npm test`)**: 86/86 tests passed after all edits, covering `canStaffModerateItem`, `findItemsNeedingExpiryPersistence`, `applyReadTimeExpiry`, `ItemDetailModal` moderation guards, PII detection, telemetry scrubbing, and privacy scans.
- **TypeScript & Linting (`tsc --noEmit`, `eslint`)**: Clean exit (`0`) with zero warnings or errors.
- **Production Bundle (`NODE_ENV=production npm run build`)**: Build succeeded (`dist/` emitted in 817ms) with dev mock modules excluded.
- **Live Browser Verification (`http://localhost:3000`)**: Inspected Desktop (`1440x900` login and Security Officer `ItemDetailModal`) and Mobile (`390x844` light feed, dark feed, and `ReportModal` after portal fix) in headless Chromium with 0 console errors and 0 console warnings.
- **Firestore Emulator Runtime Suite**: Added expanded negative and positive security rule cases in `__tests__/firestore.rules.emulator.ts`; live emulator execution (`npm run test:emulator`) could not run inside this container because Java is not installed and should be run in CI (`Temurin Java 17`) or locally with Java.
