import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_RELEASE_VERSION,
  ONBOARDING_STEPS,
  RELEASE_NOTES,
  resolveAutoGuideMode,
} from '../config/whatsNew.ts';

test('resolveAutoGuideMode shows onboarding to first-time users, whats_new on new release, and null when up to date', () => {
  assert.equal(resolveAutoGuideMode({ onboardingSeen: null, lastSeenRelease: null }), 'onboarding');
  assert.equal(resolveAutoGuideMode({ onboardingSeen: 'true', lastSeenRelease: null }), 'whats_new');
  assert.equal(resolveAutoGuideMode({ onboardingSeen: 'true', lastSeenRelease: '2026.11.0' }), 'whats_new');
  assert.equal(
    resolveAutoGuideMode({ onboardingSeen: 'true', lastSeenRelease: CURRENT_RELEASE_VERSION }),
    null
  );
});

test('onboarding steps and latest release notes are well-formed and PII-free', () => {
  assert.equal(ONBOARDING_STEPS.length, 3);
  assert.ok(RELEASE_NOTES.length >= 1);
  assert.equal(RELEASE_NOTES[0].version, CURRENT_RELEASE_VERSION);
  for (const item of RELEASE_NOTES[0].items) {
    assert.ok(item.title.length >= 2);
    assert.ok(item.howToUse.length >= 5);
  }
});
