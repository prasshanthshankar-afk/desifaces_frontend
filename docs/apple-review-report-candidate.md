# Apple guideline 1.2 — native reporting candidate (2026-12-26)
 
Base: candidate/store-submit-ios-20261222 (c85e6f79b9b9d31b4c56473d4e10323589270b61). This is a development-only isolated candidate, not proof of deployed behavior or build 46 modification.
 
- Help Center: Report offensive content.
- Saved Work (browse): Report content on a user's listed asset, transmitting only a constrained reference with the report, not a media URL.
- Existing authenticated /api/support/contact: topic general, product area face/audio/fusion/other, priority high, fixed subject, requester description, no attachment URLs. Existing support service records the context and may send normal support acknowledgement and notifications. Client references are for triage only and do not establish access rights.
- Successful response displays recorded request ID. Invalid or failed requests cannot display a new success acknowledgement.
- Local command: node --test scripts/test-content-report.mjs (five unit tests passed in isolated environment).
- Open gates: native TypeScript build and device test; authenticated DEV ticket creation and triage/removal evidence; verify private media/account isolation and any user-to-user blocking requirement; complete template inventory and removal evidence; end-to-end pre/post moderation on prompts, uploads and outputs, consent enforcement and actual evidence; physical-device recording; Apple metadata EULA and all prices, review response and approval. Do not treat this candidate as compliance certification.
- No production deployment, no paid provider calls or CI triggered intentionally. No payment code changes.
