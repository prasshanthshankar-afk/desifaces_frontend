# Native mobile UI refinement — DEV candidate

Approved design: black/graphite surfaces with muted gold primary actions,
full-width Face selection and review cards, consistent Story/Faces/Audio/Video
progress, and native layout and touch targets rather than compressed desktop rows.

The candidate combines the December parity baseline
`c7e4323b5b97722a2846a53f604f74ffd2bfef6c`,
the previously certified dependency lock
`53e0de4a7b46012640fb4488d9623bc617f35f0e`, and the verified native media
download/share fix `95d5f13cebc6bc863f7525090d4052291f5b73ce`.
Existing local worktrees, production app identity, API base configuration,
pricing, payment, entitlement, authentication and backend services are unchanged.

## Presentation changes

- Shared compact account header (tap balance to reveal plan, user, reserved/used
  information and the existing Manage Plan navigation); notification badge
  and Piku take their own touch targets.
- Piku's existing contextual conversation sheet is opened by an in-layout header
  launcher or More. Its fallback is retained on screens without a focused launcher.
- Main tab highlighting reflects Story and Creator nested routes, without
  modifying their routing contracts.
- Face cast uses full-width cards, uncropped generated Face previews, a single
  contextual Save/Reuse action, explicit presentation choice, price-first
  creation, visible progress and review actions. Batch creation is displayed
  for multi-character casts; the single-character equivalent uses the existing
  individual check/confirm flow.
- Audio uses full-width dialogue text and review controls. Existing individual and
  bulk audio/video revision limits, approval gates and price actions remain.
- Director/translation, group photo, video direction, scene and final review,
  Saved Work, both dashboard modes, Creator tabs, More and Settings received
  cohesive presentation changes. The settings environment label is derived
  from the existing DEV flag instead of hardcoded Production.
- Billing and IAP flow interiors, Creator Studio generation form logic and
  screen-specific advanced controls are intentionally retained; their common
  header/navigation is refreshed without touching payment or generation logic.

## Repeatable validation

Use Node 22.13+ or Node 24; run from the repository worktree with baseline git
history present.

```sh
npm ci
npm audit
node scripts/test-security-dependency-compat.cjs
node --test scripts/test-native-ui-refinement.cjs
node --test scripts/test-december-native-parity.mjs
python3 scripts/test-v3-mobile-capability-parity.py
python3 scripts/test-generation-progress-source.py
npx tsc --noEmit --pretty false
npm run lint
```

The new UI regression gate compares existing workflow callbacks byte-for-byte
(excluding trailing whitespace) with the pinned baseline and checks the
remaining UI action bindings, protected modules, responsive breakpoints and
visible-tab mapping. This is static evidence, not an authenticated native test.

## DEV device gate

```sh
node scripts/run-native-dev.mjs ios
# Android target:
node scripts/run-native-dev.mjs android
```

Check 320–430pt phones, a tablet where available, larger accessibility font
sizes and both orientations supported by the app. Verify no clipping, modal
scrolling, keyboard and safe area behavior, credit details, Piku open/close,
and no overlay over Face or dialogue controls.

Follow every functional test in native-dev-parity-20261217.md, including actual
DEV price quotes and credit reservations, approval and reject/revise flows,
reuse, Piku contextual response, native playback, download/share and sandbox
IAP using the correct store identity. Signed release builds remain gated on
device acceptance, backend parity and store signing. No production deployment
is performed by this UI candidate.

## Verify the running iOS simulator source (2026-12-18)

A screenshot after the initial upgrade showed the original Face cohort and
header, including strings that exist in the old parity source but not in the
UI candidate. A successful build alone therefore does not prove that the
development client loaded the intended JavaScript bundle.

After installing the DEV native app once, use
`node scripts/launch-native-ui-simulator.mjs <expected-commit-sha> [simulator-udid]`.
This launches local Metro on a new port, clears its transform cache, verifies
its reported project root against the exact clean checkout, and opens the
DEV app via its explicit URL scheme and manifest URL. It does not uninstall
the app, wipe the simulator, change dependencies, or change API settings.
The actual runtime exposes an injected revision in Settings and logs
`DF_NATIVE_UI_ACTIVE=<sha>` when the root mounts and
`DF_NATIVE_CAST_LAYOUT_ACTIVE=<sha>` when the new Face workspace loads.
No revision display is included in production UI.

Use `node --test scripts/test-native-ui-launcher.mjs` to verify the URL, source
root guard, and simulator selection. Device acceptance remains separate from
the source and launcher checks.
