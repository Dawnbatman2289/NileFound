# NileFound

A privacy-focused campus lost-and-found PWA for **Nile University of Nigeria, Abuja**, built to stay entirely on the **Firebase Spark ($0) tier**.

**Status:** working prototype (v2 improvements on branch `feat/nilefound-v2-improvements`); review security rules, run the emulator suite under JDK 25, and complete the campus checklist before broad launch.

## Features

### Student Experience & Campus Board
- Google sign-in and email/password authentication restricted to verified `@nileuniversity.edu.ng` emails (with verification cooldowns, password reset, and account-provider error handling).
- Lost and found reporting with **live opposite-type matching**, duplicate nudges, optional `brand`/`color` attributes, inline PII warnings (`detectPii` covering emails, matric numbers, and grouped Nigerian phone numbers), `maxLength` counters, and local non-secret draft persistence.
- **Verified campus locations (`src/config/locations.ts`)**: 50 entries across 7 groups for Nile University's Jabi main campus plus a separated off-campus **`Asokoro Hostel`** group, `Block A–F` alias deduplication (e.g., `Block A` ↔ `Niger House`, `Block B` ↔ `Volta`, `Block C` ↔ `Nile House`, `Victoria Estate` ↔ `Victoria Falls Estate`), **`Prof. Yusuf M. Karodia Library`**, 15 synced item categories, and centralized `HOLDING_LOCATION_META` desk labels.
- Responsive campus feed with alias-aware filters, sorting, `localStorage` Watchlist presets, shareable `/item/:id` deep links with sanitized `/publicPreviews/{itemId}`, 1-tap WhatsApp sharing, and read-time 60-day expiry.
- **My Activity & Handover**: edit/withdraw/delete own open items (deletes locked on desk-custody, verified, or returned found items), photo thumbnails, active claim chat previews, claim handover chat, and printable Claim Pickup Tickets with offline QR codes.
- **UI, Accessibility & Performance**: tri-state dark mode (`system` / `light` / `dark`) with no-FOUC pre-paint init (`public/theme-init.js`) and WCAG AA contrast (`#3BB5B5` dark accent ink), `.woff2`-only self-hosted `DM Sans` and `Fraunces` fonts, split `firebase-storage` and lazily imported `firebase-app-check` chunks, Low-Data mode, keyboard shortcuts (`/` search, `N` report, `Cmd/Ctrl+K` quick-jump Command Palette), and non-destructive `ErrorBoundary` toast handling for background `unhandledrejection` events.

### Admin Panel v2 & Officer Rapid Intake Desk
- Dual **`+ Log Found Item`** and **`+ Log Lost Report`** rapid intake workflow with sticky desk/channel defaults, Found & Lost 1-tap presets, category icon chips, auto-generated `NF-YYYY-XXXX` `refCode`, photo capture/rotation/cover ordering, and live match suggestions.
- Staff-only **`/items/{itemId}/private/intake`** subdocument isolating `shelfBin`, walk-in finder/owner contacts, anonymous finder flags, handover receipts, and staff notes away from public feed docs.
- **Direct Desk Handover** with atomic `direct_handover_<itemId>` audit logging and custody confirmation (`custodyStatus: 'confirmed'`).
- **Offline QR Bag Tags, Receipts & Pickup Tickets**: pure-TypeScript ISO/IEC 18004 SVG QR encoder (`src/utils/qrSvg.ts`) with zero network calls and zero PII on printed bag tags by default.
- **Operations Desk Tabs**: keyboard-navigable tab bar, clickable KPI cards backed by capped server counts / `/stats/campus` doc, `CustodyTab` with lazy `shelfBin` lookup, `ClaimsTab` with parallel secret compare and advisory overlap cues, `AllItemsTab` search/filters/batch actions, `AnalyticsTab` pure-CSS charts & PII-free WhatsApp **Shift Handover Summary**, `RolesTab` (root owner only), and `AuditLogTab` with 10-action server filtering and UTF-8 BOM formula-safe CSV exports.

## How it works

```mermaid
flowchart LR
  User[Verified campus user / Officer] --> App[React 19 + Vite PWA]
  App --> Auth[Firebase Auth]
  App --> Firestore[Cloud Firestore - named DB]
  App --> Storage[Cloud Storage - photos]
```

## Security and privacy

- **Spark ($0) architecture**: client-side only with zero Cloud Functions or Blaze-only paid services. `VITE_FIREBASE_APPCHECK_SITE_KEY` is optional and dynamically imported only when set.
- **Verified access & least privilege**: normal access requires a verified `@nileuniversity.edu.ng` email. `firestore.rules` enforces default-deny, strict `hasOnly` schemas, multiline-safe RE2 `(?s)` PII/CSV-prefix bans, mixed-dot Storage URL traversal rejection, owner/item-path URL pinning, `pendingClaimCount` integrity (blocking `deleteField()` bypasses), owner delete locks on desk-custody/returned found items, `isSecurity()` read scoping to desk-custody items (blocking reads of `finder_holding` private details/claims), deterministic `custody_confirmed_<itemId>` and `direct_handover_<itemId>` append-only audit logs, and read-only `/publicPreviews/{itemId}` for signed-out shared links.
- **Multi-photo uploads & Student ID protection**: non-ID items upload up to **3 compressed photos** (`WebP` / `JPEG` / `PNG`, `<= 1 MB` each) to UID-scoped Firebase Storage paths (`items/{authorId}/{itemId}/...`) with `cacheControl: private`, falling back automatically to compressed Firestore subdocuments (`items/{id}/media/{full,full_1,full_2}` plus an inline `thumbUrl <= 3 KB`) when Storage is unavailable. `student_id` items strictly block `thumbUrl`, `imageUrl`, `imageUrls`, and `media/*` in both security rules and UI.
- **Storage cleanup limitation (Spark tier)**: `storage.rules` cross-service `firestore.get()` targets only the `(default)` Firestore database, not NileFound's named database (`ai-studio-nilefoundnileuni-e363e16a-01ee-4569-ac1d-fd0a6b4eefbd`). Delegated admins delete Firestore docs while the master admin handles periodic orphaned Storage object cleanup.
- **Security headers & offline CSP hygiene**: `firebase.json` configures CSP (`script-src 'self' ...`), HSTS, `X-Frame-Options`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups`. `public/offline.html`, `public/theme-init.js`, and `docs/campus-qr-poster.html` avoid inline event handlers/scripts.
- **Secrets & self-hosting**: the Firebase web config contains public client identifiers; protection comes from security rules and HTTP-referrer-restricted API keys. Never commit service account keys or debug tokens. To self-host, replace the owner UID/email constants in `firestore.rules`, `storage.rules`, and `scripts/bootstrap-admin.mjs` alongside `firebase-applet-config.json`.
- **Vulnerability disclosure**: see `SECURITY.md` and `public/.well-known/security.txt` (GitHub Private Security Advisories only; do not email campus staff with exploit details).

> **Prototype rules note:** Review and verify `firestore.rules` and `storage.rules` (including running `npm run test:emulator` on JDK 25 and checking compiled ruleset size) before broadly sharing the app.

## Tech stack

- React 19
- TypeScript 7 (`strict: true`)
- Vite 8
- Tailwind CSS 4
- Firebase Auth, Cloud Firestore (named database), and Firebase Storage (`firebase` v13)
- Lucide React
- Self-hosted `.woff2` fonts (`DM Sans` & `Fraunces` via `@fontsource`)

## Run locally

Requires Node.js `>=24.12.0`.

```bash
npm install
npm run dev
```

Create your own Firebase project, enable Google and Email/Password authentication, configure `firebase-applet-config.json`, update owner UID/email constants in `firestore.rules`, `storage.rules`, and `scripts/bootstrap-admin.mjs`, and deploy rules plus composite indexes (`firestore.indexes.json`). On a fresh project, run `node scripts/bootstrap-admin.mjs <uid> <email>` with Firebase Admin credentials to provision the root `/admins/{uid}` and `/roles/{uid}` records.

Verify locally:

```bash
npm run lint
npm test
npm run build
```

> **ESLint coverage note:** `npm run lint` runs `eslint firestore.rules public/sw.js && tsc --noEmit`. ESLint currently covers `firestore.rules` and `public/sw.js` only (not `src/` or `__tests__/`). Strict TypeScript checking (`tsc --noEmit`) covers both `src/` and `__tests__/`, and `npm test` runs static checks including zero explicit `any` types (`__tests__/repoQuality.test.ts`), privacy/email scans (`src/utils/repoPrivacy.test.ts`), and docs/CSP hygiene checks.

With **JDK 25** installed (required by `firebase-tools@16`), run the Firestore emulator rules suite:

```bash
npm run test:emulator
```

Before deploying rules that reject legacy inline `data:image/` URLs on `items.imageUrl`, migrate legacy inline photos into `items/{id}/media/*` (the script safely skips modern HTTPS Storage URLs):

```bash
node scripts/migrate-images.mjs --dry-run
node scripts/migrate-images.mjs --apply
```

### Firebase App Check setup (optional on Spark tier)

App Check is optional on the Spark plan and remains disabled unless configured.

1. Create a **reCAPTCHA v3** site key in Google Cloud / reCAPTCHA Admin for your localhost and production domains.
2. In the Firebase Console, open **App Check**, register your web app with that reCAPTCHA v3 site key, and copy the site key.
3. Add `VITE_FIREBASE_APPCHECK_SITE_KEY="<site-key>"` to your local `.env.local` and production build environment. (Builds log an informational notice when omitted and skip importing `firebase/app-check`.)
4. For local development only, add `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=true` to your untracked `.env.local`, load the app, copy the printed debug token from the browser console, and register it under **App Check → Apps → Manage debug tokens**. Never commit a debug token.
5. Monitor verified traffic before switching Authentication, Firestore, or Cloud Storage to **Enforce**.

## Deploy & Post-Deploy Checklist

> **Important:** Do **not** deploy the M1 `firestore.rules` / `storage.rules` ahead of the M2–M4 frontend build. Client code writes new deterministic audit log IDs (`custody_confirmed_<itemId>`, `direct_handover_<itemId>`), `claims.holdingLocation`, and `custodyStatus: 'confirmed'` expected by the updated rules.

1. **Run emulator tests on JDK 25 / CI first**: execute `npm run test:emulator` (VMs with OpenJDK 21 cannot start `firebase-tools@16` Firestore emulators) and ensure `npm run lint && npm test && npm run build` pass.
2. **Confirm `storage.rules` photo filename & MIME parity**: `storage.rules` enforces matching `(photo|photo_1|photo_2|thumb).(jpg|png|webp)` filenames and MIME types (`image/jpeg`, `image/png`, `image/webp`) in lockstep with `firestore.rules` and `src/services/storage/itemPhotos.ts`.
3. **Deploy rules, indexes, and built frontend together**:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage,hosting
   ```
4. **Verify security & headers live**:
   - Check `https://nilefound.ai.studio/.well-known/security.txt` returns RFC 9116 fields with a future `Expires` date and GitHub Advisories contact.
   - Confirm Google **popup sign-in** succeeds under `Cross-Origin-Opener-Policy: same-origin-allow-popups` and that `nilefound.ai.studio` is listed in Firebase Auth Authorized Domains.
   - Check offline fallback (`public/offline.html` + `public/offline.js`) retry button works with strict CSP.
5. **Complete the 10-minute on-campus verification checklist** in [`docs/LAUNCH_KIT.md`](./docs/LAUNCH_KIT.md):
   - Confirm active hostel names on `nests.nileuniversity.edu.ng` (especially `Red Volta`, `Blue Nile`, `Orange`, and `Block C Girls' Hostel`).
   - Confirm `Block F = Ubangi House` signage.
   - Confirm Student Affairs exact building (`Nile House` vs `Student Centre`), verified desk email, and operating hours.
   - Confirm Secondary Gate Security drop-off policy, Nile University Business School building, and campus Mosque name.

## Project structure

- `src/components/` student UI, report/claim/chat modals, and `admin/` Operations Desk + Rapid Intake Desk
- `src/config/` verified campus locations (`locations.ts`), 15 item categories (`catalog.ts`), release notes & feedback URL (`whatsNew.ts`)
- `src/hooks/` state/listener hooks for auth, feed, claims, drafts, notifications, and admin desk
- `src/services/` Firebase Auth, Firestore (`items.ts`, `intake.ts`, `claims.ts`, `auditLogs.ts`, `chat.ts`, `notifications.ts`, `roles.ts`), and Storage (`itemPhotos.ts`)
- `src/utils/` matching, filtering, PII scrubbing, CSV exports, image compression, analytics, shared labels, and offline SVG QR encoder (`qrSvg.ts`)
- `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase-blueprint.json` security rules, composite indexes, and schema parity docs
- `docs/` launch kit (`LAUNCH_KIT.md`), CSP-safe printable A4 QR poster (`campus-qr-poster.html` + `campus-qr-poster.js`), and screenshots
- `scripts/` `bootstrap-admin.mjs` and `migrate-images.mjs`
- `public/` PWA manifest, icons, service worker, `offline.html`/`offline.js`, `theme-init.js`, and `.well-known/security.txt`
- `__tests__/` unit, rules-config, privacy, quality, and Firestore emulator test suites
- `.github/workflows/ci.yml` CI workflow (`verify` and `emulator` jobs)

## Known limitations and roadmap

- Expiry relies on client-triggered checks and read-time 60-day logic alongside Admin/Security Desk actions (Spark $0 tier without scheduled Cloud Functions).
- The service worker caches static assets and fonts rather than private Firebase data.
- Delegated-admin Storage orphan cleanup requires periodic master-admin action due to Spark named-database rule limits.
- Broader real-device browser/print testing, JDK 25 emulator verification, App Check enforcement, and on-campus student usability validation remain recommended before wide rollout.

## Contributing

Use focused patches, keep changes within the Spark ($0) tier, preserve security rules (author `firestore.rules` changes carefully with emulator tests), and never commit secrets or personal data. Whenever you make major user-facing changes, update `RELEASE_NOTES` and bump `CURRENT_RELEASE_VERSION` in `src/config/whatsNew.ts` before merging.

## License

MIT. See `LICENSE`.

## Author

Ayomide — Nile University of Nigeria.
