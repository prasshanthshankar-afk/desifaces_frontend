#!/usr/bin/env python3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
layout = (root / "src/app/(tabs)/_layout.tsx").read_text()
more = (root / "src/app/(tabs)/more.tsx").read_text()
spending = (root / "src/app/pricing/spending-history.tsx").read_text()
spending_card = (root / "src/components/pricing/SpendingSummaryCard.tsx").read_text()
spending_api = (root / "src/core/pricing/spendingApi.ts").read_text()
app_config = (root / "app.config.ts").read_text()
eas_config = (root / "eas.json").read_text()
story_route = (root / "src/app/(tabs)/face/story/[storyId].tsx").read_text()
multiperson_route = (root / "src/app/(tabs)/conversation.tsx").read_text()
recent_panel = (root / "src/features/story/RecentStoriesMobilePanel.tsx").read_text()
face_cohort = (root / "src/features/face/MultiPersonFaceCohortDenseScreen.tsx").read_text()
audio_api = (root / "src/features/audio/api/multiPersonStory.ts").read_text()
media_viewer = (root / "src/app/(tabs)/media/viewer.tsx").read_text()
story_final = (root / "src/features/story/MultiPersonStoryFinalScreen.tsx").read_text()
piku = (root / "src/features/assistant/AssistantOverlay.tsx").read_text()
piku_api = (root / "src/features/assistant/api/assistant.ts").read_text()
director_api = (root / "src/features/face/api/multiPersonDirector.ts").read_text()

shared_scene_screen = (root / "src/features/face/SharedSceneSetupScreen.tsx").read_text()
shared_scene_api = (root / "src/features/face/api/sharedScene.ts").read_text()
shared_scene_fusion = (root / "src/features/fusion/SharedSceneFusionScreen.tsx").read_text()
media_library = (root / "src/features/media/MediaLibraryScreen.tsx").read_text()
library_taxonomy = (root / "src/features/media/libraryTaxonomy.ts").read_text()
plan_billing = (root / "src/app/pricing/plan-billing.tsx").read_text()
upgrade_confirm = (root / "src/app/pricing/upgrade-confirm.tsx").read_text()
topup = (root / "src/features/pricing/TopUpScreen.tsx").read_text()
payments_api = (root / "src/core/payments/apiPayments.ts").read_text()
apple_iap = (root / "src/core/payments/appleIap.ts").read_text()
register_screen = (root / "src/features/auth/RegisterScreen.tsx").read_text()

# December workspace with one Creator Studio and one Conversation Studio.
for marker in ('title: "Home"', 'name="creator"', 'name="conversation"', 'name="media"', 'name="more"'):
    assert marker in layout, marker
for hidden in ('name="face" options={hiddenTabOptions}', 'name="audio" options={hiddenTabOptions}', 'name="fusion" options={hiddenTabOptions}', 'name="settings" options={hiddenTabOptions}', 'name="billing" options={hiddenTabOptions}'):
    assert hidden in layout, hidden

for removed in ('name="music"', 'name="retail"'):
    assert removed not in layout, removed
assert not (root / "src/app/(tabs)/music").exists(), "music placeholder tab tree must not ship"
assert not (root / "src/app/(tabs)/retail").exists(), "retail placeholder tab tree must not ship"

for marker in (
    'Conversation Studio',
    'Saved Work',
    'Plans & Usage',
    'Spending & Transactions',
    'Notifications',
    'Account & Settings',
    'Help & Support',
    '/pricing/spending-history',
    '<SpendingSummaryCard token={token} />',
):
    assert marker in more, marker

for marker in ('Spending & transactions', 'Money paid', 'Credits purchased', 'TRANSACTION HISTORY'):
    assert marker in spending, marker

for marker in ('credits used', 'money paid', 'Money paid and credits used are shown separately.'):
    assert marker in spending_card, marker

# Match the Web BFF pricing identity contract so spending routes receive the
# authenticated user selector expected by svc-pricing in production.
for marker in ('normalizeBearer', 'jwtUserId', '"X-User-Id"', 'endpoints.pricing.spending.summary', 'endpoints.pricing.spending.transactions'):
    assert marker in spending_api, marker

# Multi-Person Story must retain the same canonical stage progression as Web.
for marker in (
    'MultiPersonFaceSavedWorkScreen',
    'MultiPersonAudioWorkspaceScreen',
    'MultiPersonFusionDenseScreen',
    'MultiPersonStoryFinalScreen',
    'story_final',
):
    assert marker in story_route, marker

# Durable generated Face media must rehydrate from media_id after reload/resume,
# and status must come from canonical stage state rather than pricing readiness.
for marker in (
    'getFaceMediaReadUrl',
    'latestFaceOutput',
    'Identity locked',
    'Your Face is ready to review',
    'Creating this Face',
    'retry only this character',
):
    assert marker in face_cohort, marker

# Durable generated Audio must match the Web contract: media_asset_id is the
# durable identity and svc-audio mints a fresh read URL after resume/reload.
for marker in (
    'AUDIO_BASE',
    'getAudioMediaReadUrl',
    '/api/audio/assets/${encodeURIComponent(mediaAssetId)}/read-url',
    'hydrateDurableAudioUrl',
    'media_asset_id',
    'audio_url: readUrl',
):
    assert marker in audio_api, marker
assert 'return hydrateDurableAudioUrl(result);' in audio_api, 'Audio sync does not hydrate durable read URL'

# Final Story playback must use durable media identity/read-url rather than
# depending only on generation-time video URLs.
for marker in ('finalMediaId', 'getStoryFinalMediaReadUrl', 'media?.read_url'):
    assert marker in story_final, marker

# Download/share parity is intentionally compact on mobile but must preserve the
# same user capabilities for image/audio/video outputs.
for marker in (
    'Download PNG',
    'Download MP3',
    'Download MP4',
    'downloadUrl',
    'Share',
):
    assert marker in media_viewer, marker

# Recent Story discovery/continuation mirrors the Web experience.
for marker in (
    'getRecentStories',
    '/api/director/stories/recent?limit=',
    'RecentStory',
):
    assert marker in director_api, marker
for marker in (
    'RecentStoriesMobilePanel',
    'Continue where you left off',
    '/(tabs)/face/story/[storyId]',
):
    assert marker in recent_panel + multiperson_route, marker
assert 'Not Found' in recent_panel, 'recent Story raw-404 guard missing'

# Piku mobile must preserve the same backend action contract and lightweight
# **bold** rendering behavior as Web; internal Story actions navigate instead of
# becoming another chat prompt.
for marker in ('href?: string | null', 'requires_confirmation?: boolean'):
    assert marker in piku_api, marker
for marker in (
    'renderPikuText',
    'storyIdFromActionHref',
    'handleAction',
    '/(tabs)/face/story/[storyId]',
    'messageBold',
):
    assert marker in piku, marker
assert 'onPress={() => setDraft(action.label)}' not in piku, 'legacy non-navigating Piku action remains'

# Production store identity is a launch gate. Development bundle/package IDs
# must never ship through the production EAS profile.
for marker in (
    'name: localDev || testFlightDev ? "desifaces Dev" : "desifaces.ai"',
    'scheme: localDev ? "desifaces-dev" : "desifaces"',
    'bundleIdentifier: localDev ? "ai.desifaces.app.dev" : "ai.desifaces.app"',
    'package: localDev ? "ai.desifaces.app.dev" : "ai.desifaces.app"',
    '"production"',
    '"distribution": "store"',
    '"environment": "production"',
):
    assert marker in (app_config + eas_config), marker
assert 'localDev && process.env.EXPO_PUBLIC_DF_ENV !== "development"' in app_config
import json
assert json.loads(eas_config)["build"]["production"]["env"]["EXPO_PUBLIC_DF_ENV"] == "production"
assert "DF_NATIVE_VARIANT" not in json.loads(eas_config)["build"]["production"]["env"]
assert "DF_TESTFLIGHT_INTERNAL" not in json.loads(eas_config)["build"]["production"]["env"]
assert json.loads(eas_config)["build"]["development-testflight"]["env"]["DF_TESTFLIGHT_INTERNAL"] == "1"

# Group-photo launch parity: group image creation supports 2+ people while
# shared-scene Audio/Video remains limited to exactly two people for launch.
for marker in (
    'supported?: boolean',
    'max_people?: number',
    'reason?: string | null',
    'speaker_targets?: Record<string',
    'dimensions?: SharedSceneDimensions | null',
):
    assert marker in shared_scene_api, marker

for marker in (
    'Group photos can include 2 or more people.',
    'Video conversations and lip-sync currently support 2 people only.',
    'No Audio or Video credits will be requested',
    'Approve & save group photo',
    'group_photo_complete',
    'setTargets(hydratedTargets)',
    'canonical.group_photo?.speaker_targets',
    'canonical.group_photo?.dimensions',
    'Support for larger group conversations is planned for a future release.',
):
    assert marker in shared_scene_screen, marker

for marker in (
    'state.video?.supported === false',
    'state.people.speaker_count !== 2',
    'Support for larger group conversations is planned for a future release.',
):
    assert marker in shared_scene_fusion, marker

assert '3–4 person group-photo video generation will be introduced after additional testing.' not in shared_scene_fusion
assert '3–4 person group-photo video and lip-sync will be introduced after additional testing.' not in shared_scene_screen

# Saved Work keeps distinct group/multi-person taxonomy and exposes image/video
# eligibility for group photos without inventing client-side pricing rules.
for marker in (
    '"group-photos"',
    '"group-videos"',
    '"group-photo-conversation"',
    '"multi-person-conversation"',
):
    assert marker in library_taxonomy, marker

for marker in (
    'groupCapabilityLabel',
    'Image only · ${count} people',
    'Video eligible · 2 people',
    'savedWorkCategory(item)',
):
    assert marker in media_library, marker

# Billing/currency launch contract: mobile consumes shared backend pricing,
# derives INR only for India, keeps USD elsewhere, and preserves native-store
# purchase/restore paths without introducing client-side plan pricing.
for marker in (
    'billingCurrencyForCountry',
    '=== "IN" ? "INR" : "USD"',
    'apple_iap',
    'google_play',
    'Restore Apple purchases',
    'Restore Google Play purchases',
):
    assert marker in plan_billing, marker

for marker in (
    'billingCurrencyForCountry',
    '=== "IN" ? "INR" : "USD"',
    'countryCode',
    'currency: billingCurrency',
):
    assert marker in upgrade_confirm, marker
    assert marker in topup, marker

for marker in (
    '"X-Country-Code"',
    '"X-Currency"',
    'EXPO_PUBLIC_DF_FORCE_COUNTRY_CODE',
    'EXPO_PUBLIC_DF_FORCE_CURRENCY',
):
    assert marker in payments_api, marker

for marker in (
    'restoreAppleSubscriptionsAndConfirm',
    'countryCode',
    'currency',
):
    assert marker in apple_iap, marker

# Registration must remain fail-closed until the user explicitly accepts the
# Agreement and Terms & Conditions.
for marker in (
    'acceptedAgreement',
    'canSubmit = emailOk && pwOk && matchOk && acceptedAgreement && !busy',
    'Please accept the Agreement and Terms & Conditions.',
    'Agreement',
    'Terms & Conditions',
):
    assert marker in register_screen, marker

# Production mobile profile must stay on production APIs and must not carry QA
# force-country/currency overrides.
for marker in (
    'https://api.desifaces.ai',
    '"environment": "production"',
    '"distribution": "store"',
):
    assert marker in eas_config, marker
for forbidden in (
    'EXPO_PUBLIC_DF_FORCE_COUNTRY_CODE',
    'EXPO_PUBLIC_DF_FORCE_CURRENCY',
):
    assert forbidden not in eas_config, forbidden

# Mobile must not create a parallel pricing model or write pricing state.
# Backend catalog identifiers such as stripe_price_id may legitimately flow
# through billing/upgrade payloads, so only client-authored rate/SQL behavior
# is forbidden across billing surfaces.
for forbidden in ('credits_per_second', 'UPDATE pricing_', 'INSERT INTO pricing_'):
    assert forbidden not in more
    assert forbidden not in spending
    assert forbidden not in plan_billing
    assert forbidden not in upgrade_confirm
    assert forbidden not in topup

# Preserve the original navigation/spending guard against exposing raw Stripe
# catalog IDs in end-user summary surfaces.
for forbidden in ('stripe_price_id',):
    assert forbidden not in more
    assert forbidden not in spending

print('V3_MOBILE_CAPABILITY_PARITY_SOURCE_TEST=PASS')
