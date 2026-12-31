import { Platform } from "react-native";
import {
  apiCheckGoogleDevReadiness,
  apiConfirmGoogleCreditsPurchase,
  apiConfirmGoogleSubscriptionPurchase,
  assertGooglePurchaseAccount,
  type GooglePurchaseConfirmResponse,
} from "./paymentRailApi";

export type GoogleSubscriptionProductId =
  | "ai.desifaces.pro.monthly"
  | "ai.desifaces.pro.yearly"
  | "ai.desifaces.business.monthly"
  | "ai.desifaces.business.yearly";

export type GoogleCreditsProductId =
  | "ai.desifaces.credits.1000"
  | "ai.desifaces.credits.5000"
  | "ai.desifaces.credits.15000";

export const GOOGLE_SUBSCRIPTION_PRODUCTS: Record<string, GoogleSubscriptionProductId> = {
  pro_monthly_v1: "ai.desifaces.pro.monthly",
  pro_yearly_v1: "ai.desifaces.pro.yearly",
  business_monthly_v1: "ai.desifaces.business.monthly",
  business_yearly_v1: "ai.desifaces.business.yearly",
};

export const GOOGLE_SUBSCRIPTION_BASE_PLANS: Record<string, string> = {
  pro_monthly_v1: "monthly",
  pro_yearly_v1: "yearly",
  business_monthly_v1: "monthly",
  business_yearly_v1: "yearly",
};

export const GOOGLE_TOPUP_PRODUCTS: Record<string, GoogleCreditsProductId> = {
  PACK_USD_1000: "ai.desifaces.credits.1000",
  PACK_INR_1000: "ai.desifaces.credits.1000",
  credits_1000: "ai.desifaces.credits.1000",
  PACK_USD_5000: "ai.desifaces.credits.5000",
  PACK_INR_5000: "ai.desifaces.credits.5000",
  credits_5000: "ai.desifaces.credits.5000",
  PACK_USD_15000: "ai.desifaces.credits.15000",
  PACK_INR_15000: "ai.desifaces.credits.15000",
  credits_15000: "ai.desifaces.credits.15000",
};

type GooglePurchaseType = "in-app" | "subs";
type Iap = typeof import("expo-iap");
type GooglePurchase = import("expo-iap").PurchaseAndroid;
type GoogleProduct = import("expo-iap").ProductAndroid | import("expo-iap").ProductSubscriptionAndroid;
type PurchaseParams = {
  productId: GoogleCreditsProductId | GoogleSubscriptionProductId;
  basePlanId?: string | null;
  userId: string;
  countryCode?: string;
  currency?: string;
};

const PACKAGE_NAME = "ai.desifaces.app";
const PURCHASE_TIMEOUT_MS = 120_000;
const CREDIT_IDS = [...new Set(Object.values(GOOGLE_TOPUP_PRODUCTS))];
const SUBSCRIPTION_IDS = Object.values(GOOGLE_SUBSCRIPTION_PRODUCTS);

let runtime: Iap | undefined;
// A process-wide owner, never a screen-level useIAP hook. Leaving a pricing
// screen must not close the native client shared by the next screen.
let connection: Promise<void> | undefined;
let activeOperation = false;
let uncertainPurchase: { productId: string; userId: string } | undefined;

export function isGooglePlayBillingPlatform() {
  return Platform.OS === "android";
}

export function googleSubscriptionProductIdForPlan(planCode?: string | null) {
  return (GOOGLE_SUBSCRIPTION_PRODUCTS[String(planCode || "").trim()] || null) as GoogleSubscriptionProductId | null;
}

export function googleSubscriptionBasePlanIdForPlan(planCode?: string | null) {
  return GOOGLE_SUBSCRIPTION_BASE_PLANS[String(planCode || "").trim()] || null;
}

export function googleCreditsProductIdForPack(packCode?: string | null) {
  return (GOOGLE_TOPUP_PRODUCTS[String(packCode || "").trim()] || null) as GoogleCreditsProductId | null;
}

function getRuntime(): Iap {
  if (!isGooglePlayBillingPlatform()) throw new Error("Google Play Billing is only available on Android.");
  if (!runtime) {
    // Lazy load so this Android-only path does not initialize StoreKit or web.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const candidate = require("expo-iap") as Iap;
    for (const method of ["initConnection", "fetchProducts", "getAvailablePurchases", "requestPurchase", "purchaseUpdatedListener", "purchaseErrorListener"] as const) {
      if (typeof candidate?.[method] !== "function") {
        throw new Error("The pinned Google Play Billing runtime is unavailable.");
      }
    }
    runtime = candidate;
  }
  return runtime;
}

function errorCode(error: unknown) {
  return String((error as { code?: unknown })?.code ?? "").toLowerCase();
}

function errorMessage(error: unknown) {
  const value = error as { message?: unknown; debugMessage?: unknown };
  return String(value?.message || value?.debugMessage || error || "Unknown error");
}

function isDisconnected(error: unknown) {
  return ["service-disconnected", "connection-closed", "not-prepared", "init-connection"].includes(errorCode(error)) ||
    /billing client (?:is )?not ready|not connected|service disconnected|connection closed/i.test(errorMessage(error));
}

export function isGooglePlayRecoverablePurchaseError(error: unknown) {
  // Only a specific owned-item rejection can trigger a read-only recovery.
  // A timeout, cancellation or generic error must not open another purchase.
  return errorCode(error) === "already-owned" ||
    Number((error as { responseCode?: unknown })?.responseCode) === 7;
}

export async function ensureGooglePlayBillingReady() {
  const iap = getRuntime();
  if (!connection) {
    const attempt = Promise.resolve().then(async () => {
      if (await iap.initConnection() !== true) {
        throw new Error("Google Play Billing client not ready.");
      }
      console.log("GOOGLE_IAP_CONNECTION_READY", { api: "initConnection", result: true });
    });
    connection = attempt;
    void attempt.catch(() => {
      if (connection === attempt) connection = undefined;
    });
  }
  await connection;
}

// Exactly one recovery for disconnected *read* operations, rather than
// retrying purchase requests. Never retry an unexpected/store eligibility error.
async function readWithReconnect<T>(read: (iap: Iap) => Promise<T>): Promise<T> {
  await ensureGooglePlayBillingReady();
  try {
    return await read(getRuntime());
  } catch (error) {
    if (!isDisconnected(error)) throw error;
    connection = undefined;
    console.log("GOOGLE_IAP_READ_RECONNECT", { code: errorCode(error) || "disconnected" });
    await ensureGooglePlayBillingReady();
    try {
      return await read(getRuntime());
    } catch (retryError) {
      if (isDisconnected(retryError)) connection = undefined;
      throw retryError;
    }
  }
}

async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  if (activeOperation) throw new Error("Another Google Play billing operation is in progress. Please wait.");
  activeOperation = true;
  try {
    return await operation();
  } finally {
    activeOperation = false;
  }
}

function requireCanonicalProduct(params: PurchaseParams, type: GooglePurchaseType) {
  if (!params.userId || params.userId.length > 64) throw new Error("Google Play requires a signed-in desifaces account.");
  if (type === "in-app") {
    if (!CREDIT_IDS.includes(params.productId as GoogleCreditsProductId)) {
      throw new Error("Unrecognized Google Play credit pack.");
    }
  } else {
    const plan = Object.keys(GOOGLE_SUBSCRIPTION_PRODUCTS).find(key => GOOGLE_SUBSCRIPTION_PRODUCTS[key] === params.productId);
    if (!plan || params.basePlanId !== GOOGLE_SUBSCRIPTION_BASE_PLANS[plan]) {
      throw new Error("Google Play subscription product or base plan does not match the canonical catalog.");
    }
  }
}

async function fetchProducts(ids: readonly string[], type: GooglePurchaseType): Promise<GoogleProduct[]> {
  const products = await readWithReconnect(iap => iap.fetchProducts({ skus: [...ids], type }));
  const matches = (products ?? []).filter((p): p is GoogleProduct =>
    p.platform === "android" && p.type === type && ids.includes(p.id) &&
    (!p.productStatusAndroid || p.productStatusAndroid === "ok"));
  console.log("GOOGLE_IAP_PRODUCTS_DEBUG", { requested: ids, type, returnedIds: matches.map(p => p.id) });
  return matches;
}

function exactOfferToken(product: GoogleProduct, basePlanId: string): string {
  if (product.type !== "subs") throw new Error("Google Play subscription details are unavailable.");
  // A base-plan purchase must not silently select a different plan or a
  // promotional offer. 4.3.0 exposes both legacy and standardized fields.
  const base = product.subscriptionOfferDetailsAndroid?.find(o =>
    o.basePlanId === basePlanId && !o.offerId && Boolean(o.offerToken));
  if (base?.offerToken) return base.offerToken;
  // The standardized offer has a basePlanIdAndroid and an offerTokenAndroid.
  // Only a clearly identified base-plan offer may be used.
  const standard = product.subscriptionOffers?.find(o =>
    o.basePlanIdAndroid === basePlanId && (!o.id || o.id === basePlanId) && Boolean(o.offerTokenAndroid));
  if (standard?.offerTokenAndroid) return standard.offerTokenAndroid;
  throw new Error("Google Play did not return the required active subscription base plan.");
}

function oneTimeOfferToken(product: GoogleProduct): string | undefined {
  if (product.type !== "in-app") return undefined;
  // In Billing Library 8 an eligible one-time product may require an offer
  // token. Select the regular, non-promotional purchase option when supplied.
  const offers = product.oneTimePurchaseOfferDetailsAndroid;
  if (!offers?.length) return undefined;
  const regular = offers.filter(o => !o.offerId && !o.rentalDetailsAndroid && !o.preorderDetailsAndroid && Boolean(o.offerToken));
  if (regular.length !== 1) throw new Error("Google Play did not return a unique regular credit-pack purchase option.");
  return regular[0].offerToken;
}

// QA-only read, never starts a purchase. Returns exact IDs/base-plan readiness,
// not offer tokens, prices, accounts or other sensitive material.
export async function inspectGooglePlayCatalog() {
  return exclusive(async () => {
    const credits = await fetchProducts(CREDIT_IDS, "in-app");
    const subscriptions = await fetchProducts(SUBSCRIPTION_IDS, "subs");
    return {
      credits: CREDIT_IDS.map(id => {
        const product = credits.find(p => p.id === id);
        let available = false;
        try { if (product) { oneTimeOfferToken(product); available = true; } } catch { /* not eligible */ }
        return { productId: id, available };
      }),
      subscriptions: Object.keys(GOOGLE_SUBSCRIPTION_PRODUCTS).map(plan => {
        const productId = GOOGLE_SUBSCRIPTION_PRODUCTS[plan];
        const basePlanId = GOOGLE_SUBSCRIPTION_BASE_PLANS[plan];
        const product = subscriptions.find(p => p.id === productId);
        let available = false;
        try { if (product) available = Boolean(exactOfferToken(product, basePlanId)); } catch { /* missing offer */ }
        return { productId, basePlanId, available };
      }),
    };
  });
}

function isExactGooglePurchase(purchase: import("expo-iap").Purchase, params: PurchaseParams): purchase is GooglePurchase {
  const android = purchase as GooglePurchase;
  return purchase.platform === "android" && purchase.store === "google" && purchase.productId === params.productId &&
    (!purchase.ids?.length || (purchase.ids.length === 1 && purchase.ids[0] === params.productId)) &&
    (!android.packageNameAndroid || android.packageNameAndroid === PACKAGE_NAME);
}

function requireOwnedPurchased(purchase: GooglePurchase, params: PurchaseParams) {
  if (purchase.obfuscatedAccountIdAndroid !== params.userId) {
    throw new Error("Google Play purchase account could not be matched to this desifaces account. No confirmation was sent.");
  }
  if (purchase.purchaseState !== "purchased" || purchase.isSuspendedAndroid || purchase.pendingPurchaseUpdateAndroid) {
    throw new Error("Google Play purchase is pending or not active. No credits or entitlements were confirmed.");
  }
  if (params.basePlanId && purchase.currentPlanId && purchase.currentPlanId !== params.basePlanId) {
    throw new Error("Google Play purchase base plan did not match the requested plan.");
  }
  if (!purchase.purchaseToken) throw new Error("Google Play did not return a purchase token.");
}

async function findExistingPurchase(params: PurchaseParams) {
  const purchases = await readWithReconnect(iap => iap.getAvailablePurchases());
  const matching = purchases.filter(p => isExactGooglePurchase(p, params)) as GooglePurchase[];
  if (!matching.length) return undefined;
  // Never guess the owner or select a different product. Multiple owned tokens
  // for one product need a verified reconciliation, not an arbitrary choice.
  const owned = matching.filter(p => p.obfuscatedAccountIdAndroid === params.userId);
  if (matching.length !== 1 || owned.length !== 1) {
    throw new Error("Google Play has a purchase that cannot be uniquely matched to this desifaces account.");
  }
  requireOwnedPurchased(owned[0], params);
  return owned[0];
}

async function requestPurchase(params: PurchaseParams, type: GooglePurchaseType): Promise<GooglePurchase> {
  const products = await fetchProducts([params.productId], type);
  if (products.length !== 1 || products[0].id !== params.productId) {
    throw new Error("Google Play did not return the exact requested product. Check active product and license tester eligibility.");
  }
  const product = products[0];
  const offerToken = type === "subs" ? exactOfferToken(product, params.basePlanId!) : oneTimeOfferToken(product);
  const iap = getRuntime();

  // Ensure the initiating account is still signed in before opening Play UI.
  await assertGooglePurchaseAccount(params.userId);
  const startedAt = Date.now();
  return new Promise<GooglePurchase>((resolve, reject) => {
    let finished = false;
    let dispatched = false;
    let update: { remove(): void } | undefined;
    let failure: { remove(): void } | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: unknown, purchase?: GooglePurchase) => {
      if (finished) return;
      finished = true;
      if (timeout !== undefined) clearTimeout(timeout);
      update?.remove();
      failure?.remove();
      if (error) reject(error);
      else if (purchase) resolve(purchase);
      else reject(new Error("Google Play purchase completion was unavailable."));
    };
    const markUncertain = () => {
      uncertainPurchase = { productId: params.productId, userId: params.userId };
    };
    // The locked SDK is event-based. Register before dispatch, and NEVER
    // interpret requestPurchase's return value as a purchased transaction.
    try {
      update = iap.purchaseUpdatedListener(purchase => {
        if (!dispatched || !isExactGooglePurchase(purchase, params)) return;
        if (purchase.obfuscatedAccountIdAndroid !== params.userId) return;
        // Reject stale replay events from an earlier purchase. Existing tokens
        // are handled separately through getAvailablePurchases.
        if (!Number.isFinite(purchase.transactionDate) || purchase.transactionDate < startedAt - 5000) return;
        try {
          requireOwnedPurchased(purchase, params);
          finish(undefined, purchase);
        } catch (error) {
          markUncertain();
          finish(error);
        }
      });
      const handleStoreError = (error: unknown) => {
        if (finished) return;
        const code = errorCode(error);
        if (isDisconnected(error)) connection = undefined;
        if (!["user-cancelled", "already-owned", "item-unavailable", "sku-not-found", "developer-error", "sku-offer-mismatch"].includes(code)) markUncertain();
        finish(error);
      };
      failure = iap.purchaseErrorListener(error => {
        if (!dispatched) return;
        if (error.productId && error.productId !== params.productId) return;
        const ids = (error as { productIds?: string[] }).productIds;
        if (ids?.length && !ids.includes(params.productId)) return;
        handleStoreError(error);
      });
      timeout = setTimeout(() => {
        markUncertain();
        finish(new Error("Google Play did not confirm the purchase outcome. Check Play purchase history before trying again."));
      }, PURCHASE_TIMEOUT_MS);
      const google = { skus: [params.productId], obfuscatedAccountId: params.userId };
      const payload: import("expo-iap").RequestPurchaseProps = type === "subs"
        ? { type, request: { google: { ...google, subscriptionOffers: [{ sku: params.productId, offerToken: offerToken! }] } } }
        : { type, request: { google: { ...google, ...(offerToken ? { offerToken } : {}) } } };
      console.log("GOOGLE_IAP_REQUEST_START", { productId: params.productId, type });
      dispatched = true;
      void iap.requestPurchase(payload).catch(handleStoreError);
    } catch (error) {
      markUncertain();
      finish(error);
    }
  });
}

async function confirmPurchase(params: PurchaseParams, type: GooglePurchaseType, purchase: GooglePurchase) {
  requireOwnedPurchased(purchase, params);
  const payload = {
    googleProductId: params.productId,
    purchaseToken: purchase.purchaseToken!,
    packageName: PACKAGE_NAME,
    orderId: purchase.transactionId || purchase.id || null,
    countryCode: params.countryCode,
    currency: params.currency,
    expectedUserId: params.userId,
  };
  const confirmation = type === "subs"
    ? await apiConfirmGoogleSubscriptionPurchase({ ...payload, basePlanId: params.basePlanId })
    : await apiConfirmGoogleCreditsPurchase(payload);
  if (confirmation?.ok !== true || confirmation.provider !== "google_play" ||
      confirmation.google_product_id !== params.productId || confirmation.verification_mode !== "google_api") {
    throw new Error("Google Play backend did not return a verified confirmation for the exact product.");
  }
  const expectedPlan = Object.keys(GOOGLE_SUBSCRIPTION_PRODUCTS).find(key => GOOGLE_SUBSCRIPTION_PRODUCTS[key] === params.productId);
  if (type === "subs" && (confirmation.base_plan_id !== params.basePlanId || confirmation.plan_code !== expectedPlan)) {
    throw new Error("Google Play backend did not confirm the requested subscription base plan.");
  }
  // Server owns acknowledgement/consumption after verified settlement; never
  // consume client-side on an ambiguous response or duplicate a server action.
  if (type === "in-app" && (confirmation.consumption_state !== "CONSUMED" ||
      confirmation.granted_credits !== Number(params.productId.split(".").pop()))) {
    throw new Error("Google Play server has not confirmed credit-pack finalization. Check purchase status before another payment.");
  }
  if (type === "subs" && (confirmation.acknowledgement_state !== "ACKNOWLEDGED" ||
      confirmation.entitlement_state !== "active")) {
    throw new Error("Google Play server has not confirmed an active acknowledged subscription.");
  }
  if (uncertainPurchase?.productId === params.productId && uncertainPurchase.userId === params.userId) {
    uncertainPurchase = undefined;
  }
  return confirmation;
}

export function isGooglePlayCatalogOnly() {
  return Platform.OS === "android" && process.env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY === "1";
}

export function isGooglePlayDevCertification() {
  return Platform.OS === "android" && process.env.EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION === "1";
}

async function requireDevReadiness(params: PurchaseParams) {
  if (!isGooglePlayDevCertification()) return;
  if (process.env.EXPO_PUBLIC_DF_ENV !== "development" || isGooglePlayCatalogOnly()) {
    throw new Error("Invalid DEV Google payment certification build.");
  }
  const r = await apiCheckGoogleDevReadiness({ expectedUserId: params.userId,
    productId: params.productId, basePlanId: params.basePlanId, countryCode: params.countryCode });
  if (r?.ok !== true || r.scope !== "dev_catalog_and_verifier_preflight" ||
      r.environment !== "development" || r.package_name !== PACKAGE_NAME ||
      r.google_product_id !== params.productId || r.base_plan_id !== (params.basePlanId || "") ||
      r.country_code !== params.countryCode || r.currency !== params.currency ||
      r.verification_mode !== "google_api" || r.test_purchase_only !== true || r.settlement_verified !== false) {
    throw new Error("DEV Google Play billing preflight did not confirm the exact test product and environment. No purchase was opened.");
  }
  console.log("GOOGLE_IAP_DEV_PREFLIGHT_PASS", { productId: params.productId, environment: "development" });
}

function assertCatalogOnlyDisabled() {
  if (process.env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY === "1") {
    throw new Error("This DEV catalog APK is read-only. Purchases and restores are disabled pending payment certification.");
  }
}

async function purchaseAndConfirm(params: PurchaseParams, type: GooglePurchaseType): Promise<GooglePurchaseConfirmResponse> {
  return exclusive(async () => {
    assertCatalogOnlyDisabled();
    requireCanonicalProduct(params, type);
    await assertGooglePurchaseAccount(params.userId);
    await requireDevReadiness(params);
    const existing = await findExistingPurchase(params);
    if (existing) {
      uncertainPurchase = { productId: params.productId, userId: params.userId };
      return confirmPurchase(params, type, existing);
    }
    if (uncertainPurchase) throw new Error("A previous Google Play purchase outcome is unresolved. Check Play purchase history and restore before another payment.");
    let purchase: GooglePurchase;
    try {
      purchase = await requestPurchase(params, type);
    } catch (error) {
      if (!isGooglePlayRecoverablePurchaseError(error)) throw error;
      const recovered = await findExistingPurchase(params);
      if (!recovered) throw error;
      purchase = recovered;
    }
    // Prevent another purchase if the backend fails after the store event.
    uncertainPurchase = { productId: params.productId, userId: params.userId };
    return confirmPurchase(params, type, purchase);
  });
}

async function restoreAndConfirm(params: PurchaseParams, type: GooglePurchaseType): Promise<GooglePurchaseConfirmResponse> {
  return exclusive(async () => {
    assertCatalogOnlyDisabled();
    requireCanonicalProduct(params, type);
    await assertGooglePurchaseAccount(params.userId);
    await requireDevReadiness(params);
    const existing = await findExistingPurchase(params);
    if (!existing) throw new Error("No exact restorable Google Play purchase was found for this product and account.");
    return confirmPurchase(params, type, existing);
  });
}

export function purchaseGoogleCreditsPackAndConfirm(params: PurchaseParams & { productId: GoogleCreditsProductId }) {
  return purchaseAndConfirm(params, "in-app");
}

export function purchaseGoogleSubscriptionAndConfirm(params: PurchaseParams & { productId: GoogleSubscriptionProductId }) {
  return purchaseAndConfirm(params, "subs");
}

export function restoreGoogleCreditsPackAndConfirm(params: PurchaseParams & { productId: GoogleCreditsProductId }) {
  return restoreAndConfirm(params, "in-app");
}

export function restoreGoogleSubscriptionAndConfirm(params: PurchaseParams & { productId: GoogleSubscriptionProductId }) {
  return restoreAndConfirm(params, "subs");
}
