# Native dependency security candidate

Functional baseline: c7e4323b5b97722a2846a53f604f74ffd2bfef6c.
No Studio, API gateway, billing logic, native app identity, or backend changes.

The full npm audit on the baseline reported 48 affected package entries (2
critical, 12 high, 34 moderate), including upstream dependency-chain findings.
A clean install from the hardened lockfile reported zero across all severities.
Audit results are point-in-time and do not certify CocoaPods, Gradle, application
logic, or future disclosures.

Expo 55.0.31, React Native 0.83.10, and the existing IAP packages are retained.
Targeted version overrides use patched upstream libraries. The unused i18next
and react-i18next dependencies were removed after searching tracked code.
Two small local adapters preserve the legacy callable APIs expected by
query-string and React Native/build tooling, delegating all decoding and
filesystem glob operations to the actual patched upstream packages (pinned
decode-uri-component 0.5.1 and glob 15.0.8). They do not suppress npm advisories.
css-what, zod, uuid, and image-size cross prior major version boundaries;
their relevant consumer compatibility was tested, but device re-certification
is mandatory. Use Node 22.13+ or Node 24.

## Repeatable gates
```sh
npm ci
npm audit
node scripts/test-security-dependency-compat.cjs
npx tsc --noEmit --pretty false
node scripts/test-december-native-parity.mjs
python3 scripts/test-v3-mobile-capability-parity.py
python3 scripts/test-generation-progress-source.py
npm run lint
```

Remote checks: clean npm installation, full npm audit zero findings, consumer
compatibility, 10/10 contract tests, both source regression gates, TypeScript,
lint zero errors (134 existing warnings), native iOS and Android Expo prebuild,
React Native native codegen for both platforms, and both Hermes exports passed.
Simulator/device authentication and full generation/billing acceptance and
signed store builds remain required. The previously installed simulator
candidate remains the rollback baseline. No production mutations.
