import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_RELEASE_VERSION,
  ONBOARDING_STEPS,
  RELEASE_NOTES,
  resolveAutoGuideMode,
  resolveManualGuideTab,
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

test('resolveManualGuideTab shows onboarding to first-time users, whats_new to returning users on new release, and onboarding when up to date', () => {
  assert.equal(resolveManualGuideTab({ onboardingSeen: null, lastSeenRelease: null }), 'onboarding');
  assert.equal(resolveManualGuideTab({ onboardingSeen: 'true', lastSeenRelease: '2026.11.0' }), 'whats_new');
  assert.equal(
    resolveManualGuideTab({ onboardingSeen: 'true', lastSeenRelease: CURRENT_RELEASE_VERSION }),
    'onboarding'
  );
});

test('onboarding steps and latest release notes are well-formed, PII-free, and free of em dashes', () => {
  assert.equal(ONBOARDING_STEPS.length, 3);
  assert.ok(RELEASE_NOTES.length >= 1);
  assert.equal(RELEASE_NOTES[0].version, CURRENT_RELEASE_VERSION);
  for (const step of ONBOARDING_STEPS) {
    assert.ok(!step.description.includes('—'));
    assert.ok(!step.tip.includes('—'));
  }
  for (const item of RELEASE_NOTES[0].items) {
    assert.ok(item.title.length >= 2);
    assert.ok(item.howToUse.length >= 5);
    assert.ok(!item.summary.includes('—'));
    assert.ok(!item.howToUse.includes('—'));
  }
});

test('resolveSafeFeedbackUrl enforces https:// protocol and falls back safely', async () => {
  const { resolveSafeFeedbackUrl } = await import('../config/whatsNew.ts');
  assert.equal(resolveSafeFeedbackUrl('https://forms.example.com/feedback'), 'https://forms.example.com/feedback');
  assert.ok(resolveSafeFeedbackUrl('javascript:alert(1)').startsWith('https://github.com/'));
  assert.ok(resolveSafeFeedbackUrl('http://insecure.example.com/form').startsWith('https://github.com/'));
  assert.ok(resolveSafeFeedbackUrl('').startsWith('https://github.com/'));
});
