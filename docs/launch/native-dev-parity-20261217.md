# December native DEV parity candidate

Source baseline: mobile release/mobile-rollout-readiness-20261003 at
94a7a891e560c532d2e2bc62d087014751b33835; web comparison
fix/dev-saved-workflow-resume-20261216 at ecef480a40e56fd0975d901803ceefe20af14e30.
No server deployment or production data migration is included.

## Device acceptance
Use Node 22.13+ or 24 (with native TypeScript stripping for the contract tests and Expo SDK 55 compatibility), npm ci, and Xcode for iOS
or the Android SDK/JDK for Android. From a clean worktree, run:
```sh
npm ci
node scripts/run-native-dev.mjs ios
# for Android instead:
node scripts/run-native-dev.mjs android
# reconnect an installed local developer client:
node scripts/run-native-dev.mjs start
```

The script pins the DEV gateway, excludes local dotenv overrides, and uses a
separate native app identity ai.desifaces.app.dev so that local DEV installs do
not replace the production app. A separate signing provisioning profile may
be required. The store build keeps the existing app identity. Secure tokens
are separated by environment; sign in again on DEV. Existing TestFlight and
production EAS build profile identities are not changed.

### Required authenticated device smoke/regression checks (both platforms)

- Login, registration/MFA, sign-out, account switch, settings and media permissions.
- Home, Creator (image/voice/video), Conversation, Saved Work and More; Piku.
- Face T2I/I2I, previews, estimates, identity lock, uploads and reuse.
- Voice preview, original-language speech, translation opt-in, generation, saving.
- Single-person video: estimate, media selection, native playback, export, actual charge.
- Separate-person and group-photo conversations: source/target selection,
  gender confirmation, individual translation corrections/retry, explicit approval,
  creation, face mapping, voice generation, review, video generation, final assembly.
- Static and cinematic group-photo modes, failure/retry, reservation/charge verification.
- Paid audio and video revision: individual and Revise All, max two persisted revisions per candidate, approved outputs locked, fresh pricing before replacement.
- Saved Normal, Group Photo Conversation, and Multi-Person Conversation; exact
  interrupted workflow reopening, pagination, artifact reuse and no duplicate charges.
- Piku status, recorded cost/refund queries and exact saved-work opening; account switch.
- Native IAP sandbox purchase/restore, credit balances, entitlements, MFA/settings.
- Verify DEV-only gateway and production data isolation; no real production charge.

Run `npx tsc --noEmit`, `npm run lint`, `node scripts/test-december-native-parity.mjs`,
and `python3 scripts/test-v3-mobile-capability-parity.py`.
Native JavaScript/Hermes export is not a signed IPA/AAB, nor a substitute for
authenticated generation, billing, store sandbox and real-device acceptance.
Only after both device gates pass and production backend parity is confirmed,
use the existing EAS production profile for signed release builds and separate
store approval. Do not auto-submit from the DEV candidate.

Separate app identity local builds are suitable for DEV functionality acceptance. Existing store IAP product IDs must be tested in an appropriately signed sandbox build associated with the original store identity, not assumed to work under a new application ID.
