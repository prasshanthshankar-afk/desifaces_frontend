import React, { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";

import DFHeader from "../../core/ui/DFHeader";
import { DF } from "../../core/theme/colors";
import { DF_IS_DEV } from "../../core/config/env";
import { nativeUiRevision } from "../../core/diagnostics/nativeUiRevision";
import { useAuth } from "../../core/auth/AuthContext";
import { useAccountPricingSnapshot } from "../../core/pricing/useAccountPricingSnapshot";

function GlassCard({
  children,
  accent = "rgba(255,255,255,0.10)",
}: {
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: accent,
        backgroundColor: "#191919",
        padding: 16,
      }}
    >
      {children}
    </View>
  );
}

function Row({
  label,
  value,
  helper,
}: {
  label: string;
  value: string;
  helper?: string;
}) {
  return (
    <View
      style={{
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: DF.hairline,
      }}
    >
      <Text style={{ color: DF.textSoft, fontSize: 13, fontWeight: "600" }}>{label}</Text>
      <Text style={{ color: DF.text, fontSize: 16, fontWeight: "700", marginTop: 6 }}>{value}</Text>
      {!!helper && (
        <Text style={{ color: DF.muted, fontSize: 12, fontWeight: "700", lineHeight: 18, marginTop: 6 }}>
          {helper}
        </Text>
      )}
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  tone = "neutral",
}: {
  label: string;
  onPress: () => void;
  tone?: "neutral" | "primary";
}) {
  const isPrimary = tone === "primary";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{
        minHeight: 48,
        borderRadius: 16,
        paddingVertical: 13,
        paddingHorizontal: 14,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: isPrimary ? "rgba(248,184,72,0.38)" : "rgba(255,255,255,0.10)",
        backgroundColor: isPrimary ? "#D4AF60" : DF.surface,
      }}
    >
      <Text style={{ color: isPrimary ? "#101010" : DF.text, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

// MOBILE_SETTINGS_PARITY_V1
export default function SettingsScreen() {
  const auth = useAuth() as any;
  const snapshot = useAccountPricingSnapshot();

  const signedInLabel = auth?.isAuthed ? "Signed in" : "Not signed in";
  const planLabel = snapshot.planName || "Plan loading";
  const creditsSummary = useMemo(() => {
    const available = snapshot.availableLabel ? `${snapshot.availableLabel} available` : "Credits loading";
    const used = snapshot.usedLabel ? `${snapshot.usedLabel} used` : "Usage loading";
    const reserved = snapshot.reservedLabel ? `${snapshot.reservedLabel} reserved` : "0 reserved";
    return `${available} • ${used} • ${reserved}`;
  }, [snapshot.availableLabel, snapshot.usedLabel, snapshot.reservedLabel]);

const snapshotAny = snapshot as any;

const enabledFeatures = Array.isArray(snapshotAny.enabledFeatures)
  ? snapshotAny.enabledFeatures
  : Array.isArray(snapshotAny.featureFlags)
    ? snapshotAny.featureFlags
    : Array.isArray(snapshotAny.features)
      ? snapshotAny.features
      : [];

const hasFeature = (codes: string[]) => {
  const wanted = new Set(codes.map((code) => code.toLowerCase()));

  return enabledFeatures.some((feature: any) => {
    const code = String(
      feature?.code ??
        feature?.feature_code ??
        feature?.featureCode ??
        feature ??
        ""
    ).toLowerCase();

    const enabled =
      feature && typeof feature === "object" ? feature.enabled !== false : true;

    const allowed =
      feature && typeof feature === "object" ? feature.tier_allowed !== false : true;

    return wanted.has(code) && enabled && allowed;
  });
};

const hasTalkingVideo =
  Boolean(snapshotAny.hasTalkingVideo) ||
  hasFeature([
    "TALKING_VIDEO",
    "talking_video",
    "talking_video_economy",
    "talking_video_premium",
  ]);

const hasCinematicVideoDirection =
  Boolean(snapshotAny.hasCinematicVideoDirection) ||
  hasFeature(["CINEMATIC_VIDEO_DIRECTION", "cinematic_video_direction"]);

const fusionAccess =
  [
    hasTalkingVideo ? "Talking Video" : null,
    hasCinematicVideoDirection ? "Cinematic Video Direction" : null,
  ]
    .filter(Boolean)
    .join(" • ") || "Video access depends on your current plan";

const entitlementSource =
  snapshotAny.entitlementSource ||
  snapshotAny.entitlement_source ||
  snapshotAny.source ||
  snapshotAny.planSource ||
  snapshotAny.plan_source ||
  "Plan fallback";

  return (
    <View style={{ flex: 1, backgroundColor: DF.bg || DF.night }}>
      <DFHeader subtitle="Settings" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 12 }}
      >
        <GlassCard accent="rgba(248,184,72,0.28)">
          <Text style={{ color: DF.text, fontWeight: "900", fontSize: 18 }}>App settings</Text>
          <Text style={{ color: DF.muted, fontWeight: "700", fontSize: 12, lineHeight: 18, marginTop: 8 }}>
            Manage your account and plan.
          </Text>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: DF.text, fontWeight: "900", fontSize: 15 }}>Account</Text>
          <View style={{ gap: 10, marginTop: 12 }}>
            <Row
              label="Sign-in status"
              value={signedInLabel}
              helper="Current session"
            />
            <Row
              label="Current plan"
              value={planLabel}

            />
            <Row
              label="Credits"
              value={creditsSummary}

            />
          </View>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: DF.text, fontWeight: "900", fontSize: 15 }}>Video access</Text>
          <View style={{ gap: 10, marginTop: 12 }}>
            <Row
              label="Enabled video features"
              value={fusionAccess}
              helper="Feature access comes from your entitlements and plan posture."
            />
            <Row
              label="Entitlement source"
              value={entitlementSource}

            />
          </View>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: DF.text, fontWeight: "900", fontSize: 15 }}>App environment</Text>
          <View style={{ gap: 10, marginTop: 12 }}>
            <Row
              label="Environment"
              value={DF_IS_DEV ? "Development" : "Production"}
              helper="Use this to quickly confirm which environment the mobile app is pointed at."
            />
            {nativeUiRevision ? <Row label="Active DEV UI revision" value={nativeUiRevision.slice(0, 12)} helper="Revision loaded by the native runtime." /> : null}
            <Row
              label="About"
              value="desifaces.ai Mobile"
              helper="Premium creator workflows for Face, Voice, Video, Multi-Person, Saved Work, and Plans & Usage."
            />
          </View>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: DF.text, fontWeight: "900", fontSize: 15 }}>Quick actions</Text>
          <View style={{ gap: 10, marginTop: 12 }}>
            <ActionButton label="Open Plans & Usage" tone="primary" onPress={() => router.push("/pricing/plan-billing" as any)} />
            <ActionButton label="Open Dashboard" onPress={() => router.push("/(tabs)/dashboard" as any)} />
            <ActionButton label="Go to Face Studio" onPress={() => router.push("/(tabs)/face" as any)} />
            <ActionButton label="Go to Voice" onPress={() => router.push("/(tabs)/audio" as any)} />
            <ActionButton label="Go to Video" onPress={() => router.push("/(tabs)/fusion" as any)} />
          </View>
        </GlassCard>
      </ScrollView>
    </View>
  );
}
