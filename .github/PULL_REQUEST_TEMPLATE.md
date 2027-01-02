## Summary

<!-- Briefly describe what changed and why. -->

## Release Notes Check (Required for Major Changes)

> **Important:** Whenever this PR adds or changes major user-facing features, UI layouts, security behavior, or campus workflows, you **must** update `src/config/whatsNew.ts`:
> 1. Add a new entry at the top of `RELEASE_NOTES` (plain English, zero PII, zero em dashes).
> 2. Bump `CURRENT_RELEASE_VERSION` to match the new entry.

- [ ] Updated `src/config/whatsNew.ts` (`RELEASE_NOTES` and `CURRENT_RELEASE_VERSION`), or confirmed this PR has no major user-facing changes.

## Verification

- [ ] `npm run lint` passes
- [ ] `npm test` passes
- [ ] `npm run build` passes
- [ ] Tested on mobile (360px) and desktop in light and dark mode (if UI changed)
- [ ] `npm run test:emulator` passes (if `firestore.rules` changed)
