# Native iOS acceptance via TestFlight

Use the existing App Store Connect application (ID 6770987492 and bundle ID
ai.desifaces.app). The dedicated development-testflight EAS cloud profile uses
DEV-only API URLs, a Release configuration, no development client, and remote
automatic build numbers. It is a self-contained signed iOS application; neither
Metro nor the simulator is required to run it.

The application name on-device is desifaces Dev. Settings exposes Active DEV UI
revision (the first 12 characters of the actual cloud Git commit). The revision
is only present for the DEV TestFlight variant or the pinned debug simulator.
Production app metadata, endpoints, identity, submission profile, dependencies,
and generation/billing implementation stay unchanged. Existing SecureStore
authentication keys are already scoped by environment. Use a DEV test account.

Run from a clean checkout of the approved release candidate:
```sh
node scripts/build-ios-testflight.mjs <exact 40-character Git commit SHA>
```

This verifies the source and isolated build profile, checks regression tests, and
starts an EAS cloud build with the named development-testflight submission
profile. It requires access to the existing Expo project and Apple credentials;
complete any initial credential prompt privately. EAS may consume cloud build
quota. Follow the link it prints for build and submission status.

**Internal testing only:** EAS submission uploads the build to App Store Connect
for TestFlight; it does not publish the app publicly or submit it for App Store
review. Use only the existing internal tester group(s). A DEV build that shares
the production store app identity is not Apple-enforced "TestFlight Internal
Only"; do not add this build to external groups or select it for public release.
For enforced isolation in the future, create a separate DEV App Store Connect
application or use Xcode's TestFlight Internal Only distribution option. Because
this uses the existing app identity, installing the beta can replace the
installed production app on the test phone. It does not replace the public
App Store version or change any backend.

After Apple's processing completes, install the new build from TestFlight and
verify the Settings environment and revision. Use the device acceptance checklist
in native-ui-refinement-20261218.md. This is the real-device gate; automated
checks and bundling alone do not certify actual UI, generation or sandbox IAP.
Only after user acceptance should a separate production-profile build be made.

## Cloud dependency installation correction

EAS build 40 used npm 10.9.11, which rejected the certified lockfile due
to image-size/uuid/queue resolution. A broad npm 10 lock repair replaces
security-overridden dependencies, introducing new audit findings. Do not
regenerate the lockfile or run npm audit fix. The DEV TestFlight profile
now pins Node 24.24.0 (bundled npm 11.21.3), the exact toolchain that
successfully clean-installed the existing lock. The pre-install hook
verifies the actual cloud toolchain and, if necessary, selects the pinned
npm on that disposable DEV iOS runner before dependency installation.
Every other build profile is a no-op in that hook.

The dependency lock, dependency declarations, pricing and application
runtime are unchanged. The EAS log must show TESTFLIGHT_TOOLCHAIN=PASS
before npm ci; the signed TestFlight build is still the final acceptance
gate.
