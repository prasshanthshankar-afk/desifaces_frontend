import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Platform,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import DFHeader from "../../core/ui/DFHeader";
import { DF } from "../../core/theme/colors";
import { useAuth } from "../../core/auth/AuthContext";
import * as PaymentsApi from "../../core/payments/apiPayments";
import { BILLING_QUERY_OPTIONS, refreshBillingQueries } from "../../core/payments/billingQueries";
import { useResolvedPricingDisplay } from "../../core/pricing/resolvePricingDisplay";
import { appleCreditsProductIdForPack, purchaseAppleCreditsPackAndConfirm } from "../../core/payments/appleIap";
import { googleCreditsProductIdForPack, inspectGooglePlayCatalog, isGooglePlayCatalogOnly, isGooglePlayDevCertification, purchaseGoogleCreditsPackAndConfirm } from "../../core/payments/googlePlayIap";

import { DF_IS_DEV } from "../../core/config/env";

const UI = {
  bg: "#090B10",
  surface: "rgba(255,255,255,0.05)",
  surface2: "rgba(255,255,255,0.07)",
  text: "rgba(255,255,255,0.94)",
  textStrong: "#FFFFFF",
  textSoft: "rgba(255,255,255,0.66)",
  line: "rgba(255,255,255,0.08)",
  border: "rgba(255,255,255,0.10)",
  gold: "#D2B07A",
  goldSoft: "rgba(210,176,122,0.14)",
};

function readString(value: string | string[] | undefined, fallback = "") {
  if (Array.isArray(value)) return String(value[0] ?? fallback);
  return String(value ?? fallback);
}

function formatCredits(value?: number | null, fallback = "—") {
  if (value == null || !Number.isFinite(value)) return fallback;
  return `${Math.round(Math.max(0, value))}`;
}


function normalizeCountryCodeValue(value: unknown, fallback = ""): string {
  const normalized = String(value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(normalized) ? normalized : fallback;
}

function normalizeCurrencyCodeValue(value: unknown): string | null {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (!normalized) return null;
  if (normalized === "₹" || normalized === "IN") return "INR";
  if (normalized === "$" || normalized === "US") return "USD";
  if (/^[A-Z]{3}$/.test(normalized)) return normalized;
  return null;
}

function billingCurrencyForCountry(countryCode: string): "INR" | "USD" {
  return String(countryCode || "").trim().toUpperCase() === "IN" ? "INR" : "USD";
}

const FORCED_BILLING_COUNTRY_CODE = normalizeCountryCodeValue(
  process.env.EXPO_PUBLIC_DF_FORCE_COUNTRY_CODE
);
const FORCED_BILLING_CURRENCY = normalizeCurrencyCodeValue(
  process.env.EXPO_PUBLIC_DF_FORCE_CURRENCY
);

function makeIdempotencyKey(packCode: string, prefix = "wallet-topup") {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${packCode}-${Date.now()}-${rand}`;
}


function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (Array.isArray(value)) {
      const nested = firstNonEmptyString(...value);
      if (nested) return nested;
      continue;
    }
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return null;
}

function humanizeTopupError(error: any) {
  const message = String(error?.message || error || "Unable to start top-up.");

  if (/^google_dev_|^google_play_(?:api_error|auth_failed|iap_disabled)/.test(message)) {
    return `DEV billing preflight failed: ${message}. No purchase was opened.`;
  }

  if (/cancel|canceled|cancelled/i.test(message)) {
    return "Google Play purchase was canceled.";
  }

  if (/billing client not ready|not ready|not connected|service disconnected|billing unavailable|billing.*unavailable/i.test(message)) {
    return "Google Play Billing is not connected for this install. Use a Google Play-enabled emulator or Play internal testing install, sign in with a license tester account, then try again.";
  }

  if (/product.*not.*found|did not return product|not available for purchase|item unavailable|sku/i.test(message)) {
    return "Google Play did not return this credit-pack product. Confirm the product id is active in Play Console and the tester account is opted into the app testing track.";
  }

  return message;
}


function BillingFooterNav() {
  const items = [
    { key: "dashboard", label: "Home", icon: "home-outline", route: "/(tabs)/dashboard" },
    { key: "face", label: "Face", icon: "person-outline", route: "/(tabs)/face" },
    { key: "audio", label: "Audio", icon: "mic-outline", route: "/(tabs)/audio" },
    { key: "fusion", label: "Fusion", icon: "videocam-outline", route: "/(tabs)/fusion" },
  ] as const;

  return (
    <View style={styles.footerWrap}>
      <View style={styles.footerNav}>
        {items.map((item) => (
          <Pressable
            key={item.key}
            style={styles.footerItem}
            onPress={() => router.replace(item.route as any)}
          >
            <Ionicons
              name={item.icon as any}
              size={19}
              color={"rgba(255,255,255,0.62)"}
              style={{ marginBottom: 2 }}
            />
            <Text style={styles.footerLabel}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function TopUpScreen() {
  const params = useLocalSearchParams<{
    billing_result?: string;
    source?: string;
    workflow?: string;
    intent?: string;
    countryCode?: string;
    currency?: string;
  }>();
  const billingResult = readString(params.billing_result);
  const countryCodeParam = readString(params.countryCode, "");
  const currencyParam = readString(params.currency, "");

  const queryClient = useQueryClient();
  const auth = useAuth() as any;

  const countryCode = normalizeCountryCodeValue(
    firstNonEmptyString(
      countryCodeParam,
      FORCED_BILLING_COUNTRY_CODE,
      auth?.countryCode,
      auth?.country_code,
      auth?.user?.countryCode,
      auth?.user?.country_code
    ),
    "US"
  );

  const currentUserId = String(
    auth?.userId || auth?.user_id || auth?.user?.id || auth?.user?.user_id || ""
  ).trim();

  const billingProviderLabel =
    Platform.OS === "ios"
      ? "Apple In-App Purchase"
      : Platform.OS === "android"
        ? "Google Play Billing"
        : "Stripe checkout";

  const {
    data: overview,
    isLoading: overviewLoading,
    isFetching: overviewFetching,
    refetch: refetchOverview,
  } = useQuery<PaymentsApi.PaymentOverviewResponse | null>({
    queryKey: ["payments-overview", countryCode],
    queryFn: async () => PaymentsApi.apiGetPaymentsOverview(countryCode),
    ...BILLING_QUERY_OPTIONS,
  });

  const {
    data: topups,
    isLoading: topupsLoading,
    isFetching: topupsFetching,
    error: topupsError,
    refetch: refetchTopups,
  } = useQuery<PaymentsApi.PaymentTopupCatalogResponse | null>({
    queryKey: ["payments-topups-catalog", countryCode],
    queryFn: async () => PaymentsApi.apiGetTopupsCatalog(countryCode),
    ...BILLING_QUERY_OPTIONS,
  });

  const billingCurrency =
    normalizeCurrencyCodeValue(
      firstNonEmptyString(
        currencyParam,
        FORCED_BILLING_CURRENCY,
        (topups as any)?.currency,
        (topups as any)?.currency_code,
        (topups as any)?.display_currency,
        (topups as any)?.price_currency,
        (overview as any)?.currency,
        (overview as any)?.currency_code,
        (overview as any)?.display_currency,
        (overview as any)?.price_currency
      )
    ) || billingCurrencyForCountry(countryCode);

  useFocusEffect(
    useCallback(() => {
      refreshBillingQueries(queryClient, countryCode);
      refetchOverview();
      refetchTopups();
    }, [queryClient, countryCode, refetchOverview, refetchTopups])
  );

  useEffect(() => {
    if (billingResult !== "success") return;
    refreshBillingQueries(queryClient, countryCode);
    refetchOverview();
    refetchTopups();
  }, [billingResult, queryClient, countryCode, refetchOverview, refetchTopups]);

  const purchaseBusyRef = useRef(false);
  const [busyPackCode, setBusyPackCode] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [lastAndroidPack, setLastAndroidPack] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");
  const catalogOnly = isGooglePlayCatalogOnly();
  const devCertification = isGooglePlayDevCertification();
  const [catalogChecking, setCatalogChecking] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState("");
  const checkCatalog = async () => {
    if (!DF_IS_DEV || Platform.OS !== "android" || catalogChecking || purchaseBusyRef.current) return;
    setCatalogChecking(true);
    setCatalogStatus("");
    try {
      const result = await inspectGooglePlayCatalog();
      const entries = [...result.credits, ...result.subscriptions];
      const missing = entries.filter(entry => !entry.available).map(entry => entry.productId);
      setCatalogStatus(`${entries.length - missing.length}/${entries.length} Google Play products available.` +
        (missing.length ? ` Unavailable: ${missing.join(", ")}` : ""));
    } catch (error) {
      setCatalogStatus(humanizeTopupError(error));
    } finally {
      setCatalogChecking(false);
    }
  };

  const items = useMemo(() => {
    const arr = Array.isArray(topups?.items) ? [...topups.items] : [];
    arr.sort((a, b) => Number(a.display_order ?? 0) - Number(b.display_order ?? 0));
    return arr;
  }, [topups]);

  const credits = overview?.credits || null;
  const header = overview?.header || null;
  const messages = overview?.messages || null;
  const currentPlanName = overview?.current_plan?.plan_name || "Free";
  const pricingDisplay = useResolvedPricingDisplay({
    dashboardData: overview,
    fallbackPlanName: currentPlanName,
  });
  const displayAvailableCredits = pricingDisplay.availableCredits ?? credits?.available_credits ?? null;
  const displayReservedCredits = pricingDisplay.reservedCredits ?? credits?.reserved_credits ?? 0;
  const displayUsedCredits = pricingDisplay.usedCredits ?? credits?.used_credits ?? 0;
  const canTopUp = overview?.allowed_actions?.can_top_up !== false;
  const contactSalesPlan = Boolean(overview?.current_plan?.contact_sales);

  const usageLabel =
    pricingDisplay.usageLabel ||
    header?.usage_label ||
    `${formatCredits(displayAvailableCredits)} available • ${formatCredits(
      displayReservedCredits,
      "0"
    )} reserved • ${formatCredits(displayUsedCredits, "0")} used`;

  const goBilling = () =>
    router.push({
      pathname: "/pricing/plan-billing",
      params: { source: "topup", workflow: "topup", countryCode, currency: billingCurrency },
    });

  const goCompare = () =>
    router.push({
      pathname: "/pricing/compare",
      params: { source: "topup", workflow: "topup", intent: "upgrade", countryCode, currency: billingCurrency },
    });
  const goBack = () => router.back();

  const refreshAfterTopup = useCallback(async () => {
    await refreshBillingQueries(queryClient, countryCode);
    await Promise.all([refetchOverview(), refetchTopups()]);
  }, [queryClient, countryCode, refetchOverview, refetchTopups]);

  const startTopup = async (item: PaymentsApi.PaymentTopupCatalogItem) => {
    if (catalogOnly) return;
    if (Platform.OS === "android") {
      if (purchaseBusyRef.current) return;
      purchaseBusyRef.current = true;
      setLastAndroidPack(item.pack_code);
    }
    try {
      setBusyPackCode(item.pack_code);
      setErrorText("");
      setStatusText("");

      const raw = item as Record<string, any>;
      const metadata = raw.metadata && typeof raw.metadata === "object" ? raw.metadata : {};
      const rawItem = item as any;
      const rawTopups = topups as any;
      const currency =
        normalizeCurrencyCodeValue(
          firstNonEmptyString(
            currencyParam,
            FORCED_BILLING_CURRENCY,
            rawItem?.currency,
            rawItem?.currency_code,
            rawItem?.display_currency,
            rawItem?.price_currency,
            rawTopups?.currency,
            rawTopups?.currency_code,
            rawTopups?.display_currency,
            rawTopups?.price_currency,
            billingCurrency
          )
        ) || billingCurrency;

      if (Platform.OS === "ios") {
        if (!currentUserId) throw new Error("Apple top-up requires a signed-in user id.");
        const productId =
          String(raw.apple_product_id || raw.ios_product_id || metadata.apple_product_id || metadata.ios_product_id || "").trim() ||
          appleCreditsProductIdForPack(item.pack_code);
        if (!productId) throw new Error("Apple product mapping was not found for this credit pack.");
        setStatusText("Opening Apple purchase sheet…");
        await purchaseAppleCreditsPackAndConfirm({
          productId: productId as any,
          userId: currentUserId,
          countryCode,
          currency,
        });
        await refreshAfterTopup();
        setStatusText("Top-up complete. Your credits have been refreshed.");
        return;
      }

      if (Platform.OS === "android") {
        if (!currentUserId) throw new Error("Google Play top-up requires a signed-in user id.");
        const canonicalProductId = googleCreditsProductIdForPack(item.pack_code);
        const productId =
          String(raw.google_product_id || raw.android_product_id || metadata.google_product_id || metadata.android_product_id || "").trim() ||
          canonicalProductId;
        if (!canonicalProductId || canonicalProductId !== productId) throw new Error("Google Play product mapping did not match the selected credit pack.");
        setStatusText("Connecting to Google Play and checking the credit pack…");
        await purchaseGoogleCreditsPackAndConfirm({
          productId: productId as any,
          userId: currentUserId,
          countryCode,
          currency,
        });
        await refreshAfterTopup();
        setStatusText("Google Play purchase confirmed. Your credit balance has been refreshed.");
        return;
      }

      setStatusText("Opening checkout…");
      const res = await PaymentsApi.apiCreateWalletTopupCheckoutSession({
        amountMinor: item.amount_minor,
        creditsToGrant: item.credits_to_grant,
        idempotencyKey: makeIdempotencyKey(item.pack_code),
        countryCode,
        successUrl: PaymentsApi.buildTopupReturnUrl("success"),
        cancelUrl: PaymentsApi.buildTopupReturnUrl("cancel"),
      });

      if (!res.checkout_url) {
        throw new Error("Top-up checkout URL was not returned.");
      }

      await Linking.openURL(res.checkout_url);
    } catch (e: any) {
      setErrorText(humanizeTopupError(e));
      setStatusText("");
    } finally {
      purchaseBusyRef.current = false;
      setBusyPackCode(null);
    }
  };

  const loading =
    overviewLoading || overviewFetching || topupsLoading || topupsFetching;

  return (
    <View style={styles.root}>
      <DFHeader
        subtitle="top up credits"
        planLabel={pricingDisplay.planName || header?.plan_label || currentPlanName}
        usageLabel={usageLabel}
        availableCredits={displayAvailableCredits}
        reservedCredits={displayReservedCredits}
        usedCredits={displayUsedCredits}
        totalCredits={pricingDisplay.totalCredits}
        displayKindOverride={pricingDisplay.displayKind}
        onMenuPress={goBack}
        onPressMeta={goBilling}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {billingResult ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>
              {billingResult === "success" ? "Refreshing your credits" : "Top-up canceled"}
            </Text>
            <Text style={styles.noteBody}>
              {billingResult === "success"
                ? "We are refreshing your latest credit balance now."
                : "No top-up was completed. You can try again when ready."}
            </Text>
          </View>
        ) : null}

        <View style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroIcon}>
              <Ionicons name="flash-outline" size={18} color={UI.gold} />
            </View>
            <Text style={styles.heroTitle}>Top Up Credits</Text>
          </View>

          <Text style={styles.heroBody}>
            Add credits to keep creating without changing your current plan. Purchases on this device use {billingProviderLabel}.
          </Text>

          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>Available</Text>
              <Text style={styles.balanceValue}>{formatCredits(displayAvailableCredits)}</Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>Reserved</Text>
              <Text style={styles.balanceValue}>{formatCredits(displayReservedCredits, "0")}</Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>Used</Text>
              <Text style={styles.balanceValue}>{formatCredits(displayUsedCredits, "0")}</Text>
            </View>
          </View>
        </View>

        {DF_IS_DEV && Platform.OS === "android" ? (
          <View style={styles.noteCard}>
            {catalogOnly ? (
              <Text style={styles.noteBody}>Read-only DEV catalog check. Purchases and restores are disabled in this APK.</Text>
            ) : devCertification ? (
              <Text style={styles.noteBody}>DEV payment certification only. Before confirming, verify the Play payment sheet explicitly shows a test payment method. Cancel if it shows a real payment method.</Text>
            ) : null}
            <Pressable
              style={[styles.secondaryButton, (catalogChecking || busyPackCode !== null) && styles.disabled]}
              disabled={catalogChecking || busyPackCode !== null}
              onPress={checkCatalog}
            >
              <Text style={styles.secondaryButtonText}>
                {catalogChecking ? "Checking Google Play…" : "Check Google Play catalog (no charge)"}
              </Text>
            </Pressable>
            {catalogStatus ? <Text style={styles.noteBody}>{catalogStatus}</Text> : null}
          </View>
        ) : null}

        {!canTopUp ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>Top up unavailable</Text>
            <Text style={styles.noteBody}>
              {messages?.status_body ||
                (contactSalesPlan
                  ? "This enterprise account is managed outside self-serve billing. Contact DesiFaces sales or support for billing adjustments."
                  : "Your current billing policy does not allow wallet top-ups for this account.")}
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Choose a credit pack</Text>

        {loading ? (
          <View style={styles.noteCard}>
            <ActivityIndicator color={UI.gold} />
            <Text style={styles.noteBody}>Loading live top-up packs…</Text>
          </View>
        ) : null}

        {!loading && topupsError ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>Unable to load top-up packs</Text>
            <Text style={styles.noteBody}>
              {String((topupsError as any)?.message || "Please try again shortly.")}
            </Text>
          </View>
        ) : null}

        {!loading && !topupsError && items.length === 0 ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>No top-up packs available</Text>
            <Text style={styles.noteBody}>Top-up pack data is not available right now.</Text>
          </View>
        ) : null}

        {items.map((pack) => (
          <View
            key={pack.pack_code}
            style={[styles.packCard, pack.recommended ? styles.packCardRecommended : null]}
          >
            <View style={styles.packTopRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.packTitleRow}>
                  <Text style={styles.packTitle}>{pack.title}</Text>
                  {pack.recommended ? (
                    <View style={styles.recommendedBadge}>
                      <Text style={styles.recommendedBadgeText}>Recommended</Text>
                    </View>
                  ) : null}
                </View>
                {pack.subtitle ? <Text style={styles.packSubtitle}>{pack.subtitle}</Text> : null}
              </View>

              <View style={styles.packCreditsPill}>
                <Text style={styles.packCreditsValue}>{pack.credits_to_grant}</Text>
                <Text style={styles.packCreditsLabel}>credits</Text>
              </View>
            </View>

            <Text style={styles.packPrice}>{pack.price_label}</Text>

            {Platform.OS === "android" && lastAndroidPack === pack.pack_code && (errorText || statusText) ? (
              <Text accessibilityLiveRegion="polite" style={styles.noteBody}>{errorText || statusText}</Text>
            ) : null}
            <View style={styles.packActions}>
              <Pressable
                style={[
                  styles.primaryButton,
                  ((Platform.OS === "android" ? busyPackCode !== null : busyPackCode === pack.pack_code) || !canTopUp || catalogOnly) && styles.disabled,
                ]}
                onPress={() => startTopup(pack)}
                disabled={(Platform.OS === "android" ? busyPackCode !== null : busyPackCode === pack.pack_code) || !canTopUp || catalogOnly}
              >
                {busyPackCode === pack.pack_code ? (
                  <ActivityIndicator color="#1B1308" />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    {Platform.OS === "ios"
                      ? "Buy with Apple"
                      : Platform.OS === "android"
                        ? (catalogOnly ? "Purchases disabled" : devCertification ? "Test Google Play purchase" : "Buy with Google Play")
                        : pack.cta_label || "Continue"}
                  </Text>
                )}
              </Pressable>

              <Pressable
                style={styles.secondaryButton}
                onPress={canTopUp ? goCompare : goBilling}
              >
                <Text style={styles.secondaryButtonText}>
                  {canTopUp ? "Upgrade instead" : "View billing"}
                </Text>
              </Pressable>
            </View>
          </View>
        ))}

        {statusText ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>Top-up status</Text>
            <Text style={styles.noteBody}>{statusText}</Text>
          </View>
        ) : null}

        {errorText ? (
          <View style={styles.noteCard}>
            <Text style={styles.noteTitle}>Unable to start top-up</Text>
            <Text style={styles.noteBody}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>

      <BillingFooterNav />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.bg },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 112, gap: 14 },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.surface,
    padding: 16,
    gap: 12,
  },
  heroHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: UI.border,
    backgroundColor: UI.goldSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: UI.textStrong, fontSize: 18, fontWeight: "900" },
  heroBody: { color: UI.textSoft, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  balanceRow: { flexDirection: "row", gap: 10 },
  balanceItem: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: UI.border,
    backgroundColor: UI.surface2,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  balanceLabel: { color: UI.textSoft, fontSize: 11, fontWeight: "700" },
  balanceValue: { color: UI.textStrong, fontSize: 18, fontWeight: "900", marginTop: 4 },
  sectionTitle: {
    color: UI.textStrong,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.3,
    marginTop: 2,
  },
  packCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.surface,
    padding: 16,
    gap: 14,
  },
  packCardRecommended: {
    borderColor: UI.gold,
    backgroundColor: "rgba(210,176,122,0.09)",
  },
  packTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  packTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  packTitle: { color: UI.textStrong, fontSize: 16, fontWeight: "900" },
  packSubtitle: {
    color: UI.textSoft,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
    marginTop: 6,
  },
  recommendedBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.gold,
    backgroundColor: UI.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  recommendedBadgeText: { color: UI.textStrong, fontSize: 10, fontWeight: "900" },
  packCreditsPill: {
    minWidth: 88,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: UI.border,
    backgroundColor: UI.surface2,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  packCreditsValue: { color: UI.textStrong, fontSize: 22, fontWeight: "900" },
  packCreditsLabel: { color: UI.textSoft, fontSize: 11, fontWeight: "700", marginTop: 2 },
  packPrice: { color: UI.gold, fontSize: 16, fontWeight: "900" },
  packActions: { flexDirection: "row", gap: 10 },
  primaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: UI.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  primaryButtonText: { color: "#1B1308", fontSize: 13, fontWeight: "900" },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: UI.border,
    backgroundColor: UI.surface2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  secondaryButtonText: { color: UI.textStrong, fontSize: 13, fontWeight: "800" },
  noteCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.surface,
    padding: 14,
    gap: 6,
  },
  noteTitle: { color: UI.textStrong, fontSize: 13, fontWeight: "900" },
  noteBody: { color: UI.textSoft, fontSize: 12, lineHeight: 18, fontWeight: "600" },
  disabled: { opacity: 0.7 },
  footerWrap: {
    backgroundColor: DF.night,
    borderTopColor: "rgba(255,255,255,0.10)",
    borderTopWidth: 1,
    height: 72,
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 16,
  },
  footerNav: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerItem: {
    minWidth: 74,
    maxWidth: 92,
    marginHorizontal: 6,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  footerLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.1,
    marginTop: 2,
    color: "rgba(255,255,255,0.62)",
  },
});
