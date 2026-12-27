# Apple Guideline 1.2 — Face Studio catalog freshness candidate (2026-12-27)

Base: isolated native reporting candidate b2b0755117a6874a6569f6fe69716665c4f65c16.

## Changes
- Remove persisted catalog/ETag reads and fallback, and require authenticated HTTP 200 with a validated revision and language.
- Preserve legacy path fallbacks only for HTTP 404. Inactive entries are excluded; malformed responses, failed authentication, network/server failures, and 304 without a fresh body fail closed.
- Scope the React Query key to the current authenticated user, refresh on focus/reconnect and foreground re-entry, hide retained data while revalidating or after errors, and refresh when opening the context/use-case selectors.
- Recheck revision and active selections immediately before pricing preview and job creation. Changes in revision or setup invalidate an existing quote. No price or billing changes.
- A removed selection falls back to the existing benign general/default selection logic or no selection. The user needs a fresh price check after a catalog change.
- During service or connectivity failure Face Studio cannot create jobs until a valid catalog returns. Additional authenticated GETs use the existing catalog route, with no new provider or infrastructure; actual latency/operating impact needs DEV validation.

## Offline verification
`node --test scripts/test-face-catalog.mjs scripts/test-content-report.mjs` on Node 24.24.0: 36 passed, 0 failed (31 catalog checks, including 1 static screen integration check, plus 5 existing report checks). Fetch tests use synthetic data and mocked HTTP responses only. No new dependencies, paid API calls, or paid infrastructure. Not a full native build or device run.

## Outstanding review gates
This is a source candidate, not proof of what build 46 serves or that all objectionable templates have been removed. Do not represent it as Apple compliance or release certification.
- Verify real DEV catalog contents, all remotely delivered template surfaces and removal list; verify no stale, inactive, or unsafe server-side selections are accepted (including direct API requests/concurrency).
- Compile native app; run authenticated DEV iOS and Android regression, account-switch/foreground/reconnect, catalog failure/recovery, quote and generation checks, plus authenticated reporting and moderation triage.
- Verify pre/post moderation across prompts, uploads, generated results, all studios, photo consent, report/removal workflow, and private media/user isolation on the actual build.
- Prepare complete Apple documentation, public non-expiring physical-device recording and reviewer response only with verified evidence. Verify metadata EULA and USD/INR product prices against the authoritative production catalog.
- No DEV or production deployments, store mutations, Stripe/Google configuration changes, paid orders, or live settlement claims in this run.
