import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import PikuLauncher from "../../features/assistant/PikuLauncher";
import { stackNativeHeader } from "../studio/nativeLayout";

import { NotificationBell } from "../../components/notifications/NotificationBell";
import { DF } from "../theme/colors";
import { useResolvedPricingDisplay } from "../pricing/resolvePricingDisplay";
import { useAuth } from "../auth/AuthContext";

type StatusTone = "green" | "amber" | "red";

function titleCaseFromEmail(email?: string | null) {
  const raw = String(email ?? "").trim();
  if (!raw || !raw.includes("@")) return null;

  const local = raw.split("@")[0].replace(/[._-]+/g, " ").trim();
  if (!local) return null;

  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseNumericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const cleaned = value.replace(/,/g, "");
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;

  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstNumericValue(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = parseNumericValue(value);
    if (parsed != null) return parsed;
  }
  return null;
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;

  const text = String(value).trim();
  if (!text) return null;
  if (/^function\b/i.test(text)) return null;
  return text;
}

function getNested(obj: any, path: string): unknown {
  return path.split(".").reduce((acc, key) => {
    if (acc == null || typeof acc !== "object") return undefined;
    return acc[key];
  }, obj);
}

function pickFromPaths(obj: any, paths: string[]): string | null {
  for (const path of paths) {
    const text = cleanText(getNested(obj, path));
    if (text) return text;
  }
  return null;
}

function formatWhole(value: number | null | undefined, fallback = "0") {
  if (value == null || !Number.isFinite(value)) return fallback;
  return `${Math.max(0, Math.round(value))}`;
}

function resolveDisplayName(auth: any): string | null {
  if (!auth) return null;

  const directName = pickFromPaths(auth, [
    "fullName",
    "full_name",
    "displayName",
    "display_name",
    "name",
    "user.fullName",
    "user.full_name",
    "user.displayName",
    "user.display_name",
    "user.name",
    "profile.fullName",
    "profile.full_name",
    "profile.displayName",
    "profile.display_name",
    "profile.name",
    "session.user.fullName",
    "session.user.full_name",
    "session.user.displayName",
    "session.user.display_name",
    "session.user.name",
    "session.fullName",
    "session.name",
    "me.fullName",
    "me.full_name",
    "me.displayName",
    "me.display_name",
    "me.name",
    "account.fullName",
    "account.full_name",
    "account.displayName",
    "account.display_name",
    "account.name",
  ]);

  if (directName) return directName;

  const firstName = pickFromPaths(auth, [
    "firstName",
    "first_name",
    "given_name",
    "user.firstName",
    "user.first_name",
    "user.given_name",
    "profile.firstName",
    "profile.first_name",
    "profile.given_name",
    "session.user.firstName",
    "session.user.first_name",
    "session.user.given_name",
    "me.firstName",
    "me.first_name",
    "me.given_name",
    "account.firstName",
    "account.first_name",
    "account.given_name",
  ]);

  const lastName = pickFromPaths(auth, [
    "lastName",
    "last_name",
    "family_name",
    "user.lastName",
    "user.last_name",
    "user.family_name",
    "profile.lastName",
    "profile.last_name",
    "profile.family_name",
    "session.user.lastName",
    "session.user.last_name",
    "session.user.family_name",
    "me.lastName",
    "me.last_name",
    "me.family_name",
    "account.lastName",
    "account.last_name",
    "account.family_name",
  ]);

  const combinedName = [firstName, lastName].filter(Boolean).join(" ").trim();
  if (combinedName) return combinedName;

  const username = pickFromPaths(auth, [
    "username",
    "preferred_username",
    "handle",
    "user.username",
    "user.preferred_username",
    "user.login",
    "user.handle",
    "profile.username",
    "profile.preferred_username",
    "profile.login",
    "profile.handle",
    "session.user.username",
    "session.user.preferred_username",
    "session.user.login",
    "me.username",
    "me.preferred_username",
    "account.username",
    "account.preferred_username",
  ]);

  if (username) return username;

  const email = pickFromPaths(auth, [
    "email",
    "user.email",
    "profile.email",
    "session.user.email",
    "session.email",
    "me.email",
    "account.email",
    "claims.email",
    "token.email",
    "tokenPayload.email",
  ]);

  return titleCaseFromEmail(email);
}

export default function DFHeader({
  subtitle,
  rightPill = "ONLINE",
  planLabel,
  usageLabel,
  statusTone = "green",
  onMenuPress,
  onPressMeta,
  availableCredits,
  reservedCredits,
  usedCredits,
  totalCredits,
  displayKindOverride,
  billingValueLabelOverride,
  scheduledChangeLabel,
  scheduledChangeCompactLabel,
}: {
  subtitle?: string;
  rightPill?: string;
  planLabel?: string;
  usageLabel?: string;
  statusTone?: StatusTone;
  onMenuPress?: () => void;
  onPressMeta?: () => void;
  availableCredits?: number | null;
  reservedCredits?: number | null;
  usedCredits?: number | null;
  totalCredits?: number | null;
  displayKindOverride?: "credits" | "postpaid";
  billingValueLabelOverride?: string | null;
  scheduledChangeLabel?: string | null;
  scheduledChangeCompactLabel?: string | null;
}) {
  const auth = useAuth() as any;
  const { width, fontScale } = useWindowDimensions();
  const [detailsVisible, setDetailsVisible] = useState(false);
  const isAuthReady = Boolean(auth?.isReady);
  const isAuthed = Boolean(auth?.isAuthed && auth?.token);
  const shouldShowNotificationBell = isAuthReady && isAuthed;

  const resolved = useResolvedPricingDisplay({
    fallbackPlanName: cleanText(planLabel) ?? undefined,
  });

  const displayName = resolveDisplayName(auth);

  const effectivePlanName =
    resolved.planName || cleanText(planLabel) || "Loading";

  const effectiveDisplayKind = displayKindOverride || resolved.displayKind;

  const explicitAvailable = firstNumericValue(availableCredits);
  const explicitReserved = firstNumericValue(reservedCredits);
  const explicitUsed = firstNumericValue(usedCredits);
  const explicitTotal = firstNumericValue(totalCredits);

  const hasExplicitCredits =
    explicitAvailable != null ||
    explicitReserved != null ||
    explicitUsed != null ||
    explicitTotal != null;

  const hasResolvedCredits =
    resolved.availableCredits != null ||
    resolved.reservedCredits != null ||
    resolved.usedCredits != null ||
    resolved.totalCredits != null;

  const shouldUseExplicitCredits = hasExplicitCredits && !hasResolvedCredits;

  const effectiveAvailableCredits = shouldUseExplicitCredits
    ? Math.max(0, explicitAvailable ?? 0)
    : Math.max(0, resolved.availableCredits ?? explicitAvailable ?? 0);

  const effectiveReservedCredits = shouldUseExplicitCredits
    ? Math.max(0, explicitReserved ?? 0)
    : Math.max(0, resolved.reservedCredits ?? explicitReserved ?? 0);

  const effectiveUsedCredits = shouldUseExplicitCredits
    ? Math.max(0, explicitUsed ?? 0)
    : Math.max(0, resolved.usedCredits ?? explicitUsed ?? 0);

  const effectiveTotalCredits =
    resolved.totalCredits != null && resolved.totalCredits > 0
      ? resolved.totalCredits
      : shouldUseExplicitCredits && explicitTotal != null && explicitTotal > 0
        ? explicitTotal
        : null;

  const defaultPlanAndUser =
    [effectivePlanName, displayName].filter(Boolean).join(" • ") || null;

  const compactCreditHeaderLabel =
    effectiveDisplayKind === "credits" &&
    (effectiveAvailableCredits != null || effectiveReservedCredits != null)
      ? `${formatWhole(effectiveAvailableCredits, "0")} available • ${formatWhole(
          effectiveReservedCredits,
          "0"
        )} reserved`
      : null;

  const compactUsageText =
    effectiveDisplayKind === "postpaid"
      ? resolved.usageLabel ||
        resolved.compactUsageLabel ||
        cleanText(usageLabel) ||
        null
      : compactCreditHeaderLabel ||
        resolved.readableAvailableLabel ||
        resolved.compactUsageLabel ||
        cleanText(usageLabel) ||
        null;

  const batteryMetrics = useMemo(() => {
    if (effectiveDisplayKind !== "credits") return null;

    const safeAvailable = Math.max(0, effectiveAvailableCredits ?? 0);
    const total = effectiveTotalCredits;

    const availablePct =
      total && total > 0
        ? clamp01(safeAvailable / total)
        : clamp01(1 - (resolved.usagePercent ?? 0));

    const chargeColor =
      availablePct < 0.2
        ? "#FF453A"
        : availablePct < 0.5
          ? "#FFD60A"
          : "#32D74B";

    return {
      availablePct,
      chargeColor,
      valueLabel:
        compactUsageText ||
        (total && total > 0
          ? `${formatWhole(safeAvailable, "0")} / ${formatWhole(
              total,
              "0"
            )} credits available`
          : `${formatWhole(safeAvailable, "0")} credits available`),
    };
  }, [
    effectiveDisplayKind,
    effectiveAvailableCredits,
    effectiveTotalCredits,
    resolved.usagePercent,
    compactUsageText,
  ]);

  const postpaidMetrics = useMemo(() => {
    if (effectiveDisplayKind !== "postpaid") return null;

    const safeUsed = Math.max(0, effectiveUsedCredits ?? 0);
    const safeReserved = Math.max(0, effectiveReservedCredits ?? 0);
    const totalActivity = safeUsed + safeReserved;

    const usedPct = totalActivity > 0 ? clamp01(safeUsed / totalActivity) : 0.72;
    const reservedPct =
      totalActivity > 0 ? clamp01(safeReserved / totalActivity) : 0;

    return {
      usedPct,
      reservedPct,
      reservedOffsetPct: usedPct,
      valueLabel:
        cleanText(billingValueLabelOverride) ||
        (resolved.billingValue ? `${resolved.billingValue} billing` : "Postpaid billing"),
      caption:
        compactUsageText ||
        (totalActivity > 0
          ? `${formatWhole(safeUsed, "0")} used • ${formatWhole(
              safeReserved,
              "0"
            )} reserved`
          : "Usage billed after completion"),
    };
  }, [
    effectiveDisplayKind,
    effectiveUsedCredits,
    effectiveReservedCredits,
    resolved.billingValue,
    billingValueLabelOverride,
    compactUsageText,
  ]);

  const headerTopLabel =
    cleanText(scheduledChangeLabel) || defaultPlanAndUser;

  const headerBottomLabel =
    cleanText(scheduledChangeCompactLabel) ||
    compactUsageText ||
    batteryMetrics?.valueLabel ||
    postpaidMetrics?.valueLabel ||
    null;

  useEffect(() => {
    if (!__DEV__) return;
    const screenTag = cleanText(subtitle) || cleanText(rightPill) || "header";
    try {
      console.log(
        `[DF_PRICING][DFHeader:${screenTag}]`,
        JSON.stringify(
          {
            resolved: {
              source: resolved.source,
              accountTruthSource: (resolved as any).accountTruthSource ?? null,
              planName: resolved.planName,
              displayKind: resolved.displayKind,
              settlementKind: resolved.settlementKind,
              availableCredits: resolved.availableCredits,
              reservedCredits: resolved.reservedCredits,
              usedCredits: resolved.usedCredits,
              totalCredits: resolved.totalCredits,
              usageLabel: resolved.usageLabel,
            },
            rendered: {
              effectivePlanName,
              effectiveDisplayKind,
              effectiveAvailableCredits,
              effectiveReservedCredits,
              effectiveUsedCredits,
              effectiveTotalCredits,
              compactUsageText,
              shouldUseExplicitCredits,
            },
          },
          null,
          2
        )
      );
    } catch {}
  }, [
    subtitle,
    rightPill,
    resolved.source,
    (resolved as any).accountTruthSource,
    resolved.planName,
    resolved.displayKind,
    resolved.settlementKind,
    resolved.availableCredits,
    resolved.reservedCredits,
    resolved.usedCredits,
    resolved.totalCredits,
    resolved.usageLabel,
    effectivePlanName,
    effectiveDisplayKind,
    effectiveAvailableCredits,
    effectiveReservedCredits,
    effectiveUsedCredits,
    effectiveTotalCredits,
    compactUsageText,
    shouldUseExplicitCredits,
  ]);

  const fallbackStatusColor =
    statusTone === "red"
      ? "#FF3131"
      : statusTone === "amber"
        ? DF.gold ?? "#D2B07A"
        : "#39FF14";

  const showMetaBlock = Boolean(
    headerTopLabel || headerBottomLabel || batteryMetrics || postpaidMetrics
  );

  const compactBalance = effectiveDisplayKind === "credits"
    ? (hasResolvedCredits || hasExplicitCredits ? Math.round(effectiveAvailableCredits).toLocaleString() : "—")
    : "Billing";
  const stacked = stackNativeHeader(width, fontScale, compactBalance);

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <View style={[styles.wrap, stacked && styles.stacked]}>
        <View style={styles.left}>
          {onMenuPress ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Open menu" style={styles.menuBtn} onPress={onMenuPress}>
              <Ionicons name="menu-outline" size={23} color={DF.text} />
            </Pressable>
          ) : null}
          <Image source={require("../../../assets/brand/desifaces-logo.png")} style={styles.logo} contentFit="contain" />
          <View style={styles.textBlock}>
            <Text style={styles.wordmarkText}>
              <Text style={styles.wordmarkMain}>desifaces</Text>
              <Text style={styles.wordmarkAi}>.ai</Text>
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>
        <View style={[styles.actions, stacked && styles.stackedActions]}>
          {showMetaBlock ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={effectiveDisplayKind === "credits" ? `${compactBalance} available credits. Account and billing details` : "Billing details"}
              accessibilityState={{ expanded: detailsVisible }}
              onPress={() => setDetailsVisible(current => !current)}
              style={styles.balanceButton}
            >
              <Ionicons name={effectiveDisplayKind === "credits" ? "wallet-outline" : "card-outline"} color={DF.brandStrong} size={15} />
              <Text style={styles.balanceText}>{compactBalance}</Text>
              <Ionicons name={detailsVisible ? "chevron-up" : "chevron-down"} size={12} color={DF.brandStrong} />
            </Pressable>
          ) : rightPill ? (
            <View style={styles.status}>
              <View style={[styles.statusDot, { backgroundColor: fallbackStatusColor }]} />
              <Text style={styles.subtitle}>{rightPill}</Text>
            </View>
          ) : null}
          {shouldShowNotificationBell ? <NotificationBell /> : null}
          {shouldShowNotificationBell ? <PikuLauncher /> : null}
        </View>
      </View>
      {detailsVisible && showMetaBlock ? (
        <View style={styles.details}>
          {headerTopLabel ? <Text style={styles.detailsTitle}>{headerTopLabel}</Text> : null}
          {headerBottomLabel ? <Text style={styles.detailsText}>{headerBottomLabel}</Text> : null}
          {effectiveDisplayKind === "credits" && compactCreditHeaderLabel && compactCreditHeaderLabel !== headerBottomLabel ? <Text style={styles.detailsText}>{compactCreditHeaderLabel}</Text> : null}
          {postpaidMetrics?.valueLabel && postpaidMetrics.valueLabel !== headerBottomLabel ? <Text style={styles.detailsText}>{postpaidMetrics.valueLabel}</Text> : null}
          {postpaidMetrics?.caption && postpaidMetrics.caption !== headerBottomLabel ? <Text style={styles.detailsText}>{postpaidMetrics.caption}</Text> : null}
          {scheduledChangeLabel && defaultPlanAndUser ? <Text style={styles.detailsText}>{defaultPlanAndUser}</Text> : null}
          {batteryMetrics ? (
            <View accessibilityLabel="Available credit level" style={styles.creditTrack}>
              <View style={[styles.creditFill, {width: `${batteryMetrics.availablePct * 100}%`, backgroundColor: batteryMetrics.chargeColor}]} />
            </View>
          ) : null}
          {postpaidMetrics ? (
            <View accessibilityLabel="Postpaid usage and reservations" style={styles.creditTrack}>
              <View style={[styles.creditFill, {width: `${postpaidMetrics.usedPct * 100}%`, backgroundColor: DF.brand}]} />
              {postpaidMetrics.reservedPct > 0 ? <View style={[styles.creditFill, {left: `${postpaidMetrics.reservedOffsetPct * 100}%`, width: `${postpaidMetrics.reservedPct * 100}%`, backgroundColor: DF.cyan}]} /> : null}
            </View>
          ) : null}
          {onPressMeta ? (
            <Pressable accessibilityRole="button" style={styles.manageButton} onPress={() => {setDetailsVisible(false); onPressMeta();}}>
              <Text style={styles.manageText}>Manage plan & billing</Text><Ionicons name="chevron-forward" size={17} color={DF.brandStrong} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.divider} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: DF.bg },
  wrap: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 5 },
  stacked: { flexDirection: "column", alignItems: "stretch" },
  left: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 },
  menuBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  logo: { width: 28, height: 28 },
  textBlock: { flex: 1, minWidth: 0, gap: 2 },
  wordmarkText: { fontSize: 16, fontWeight: "800" },
  wordmarkMain: { color: DF.brandWordmark },
  wordmarkAi: { color: DF.aiWordmark },
  subtitle: { color: DF.textSoft, fontSize: 12, lineHeight: 16, fontWeight: "500" },
  actions: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 0 },
  stackedActions: { justifyContent: "flex-end", flexWrap: "wrap" },
  balanceButton: { minHeight: 44, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderWidth: 1, borderColor: "rgba(212,175,96,0.55)", borderRadius: 12, backgroundColor: "rgba(212,175,96,0.06)" },
  balanceText: { color: DF.brandStrong, fontSize: 13, fontWeight: "700" },
  status: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  details: { marginHorizontal: 16, marginBottom: 10, borderRadius: 14, padding: 14, backgroundColor: "#191919", borderColor: DF.border, borderWidth: 1, gap: 7 },
  detailsTitle: { color: DF.text, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  detailsText: { color: DF.textSoft, fontSize: 13, lineHeight: 19 },
  creditTrack: { height: 5, borderRadius: 4, position: "relative", overflow: "hidden", backgroundColor: DF.surface3 },
  creditFill: { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 4 },
  manageButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  manageText: { flex: 1, color: DF.brandStrong, fontSize: 14, fontWeight: "700" },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: DF.border },
});
