// Expo IAP 4.3 uses event-based StoreKit purchases. No backend or store
// confirmation is simulated here; the caller must verify the JWS server-side.
type Subscription = { remove?: () => void; unsubscribe?: () => void };
type Runtime = {
  requestPurchase: (params: any) => Promise<any>;
  purchaseUpdatedListener: (callback: (value: any) => void) => Subscription;
  purchaseErrorListener: (callback: (error: any) => void) => Subscription;
  getPendingTransactionsIOS?: () => Promise<any[]>;
};
type Params = {
  productId: string;
  userId: string;
  timeoutMs?: number;
  recoveryMs?: number;
};

const uncertain = new Set<string>();
let inFlight = false;
const pendingMessage = "Apple has not confirmed the purchase yet. No credits have been granted by desifaces. Finish or cancel the Apple sheet, then check the same plan again. Do not make another purchase while it is pending.";
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
const array = (v: any): any[] => Array.isArray(v) ? v : Array.isArray(v?.purchases) ? v.purchases : v ? [v] : [];
function signedTransaction(p: any): string {
  return [p?.purchaseToken, p?.signedTransactionInfo, p?.signedTransactionInfoIOS, p?.signed_transaction_info,
    p?.signedTransactionInfoIos, p?.transactionInfoIOS, p?.transactionInfoIos, p?.jwsRepresentation, p?.transactionReceipt]
    .map(str).find(v => /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v)) || "";
}
function hints(jws: string): any {
  // Untrusted routing hints only. The backend still verifies the signature,
  // bundle, environment, product and account before granting anything.
  try {
    const payload = jws.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(globalThis.atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")));
  } catch { return null; }
}
function match(raw: any, p: Params): any | undefined {
  return array(raw).find(item => {
    const jws = signedTransaction(item);
    const data = hints(jws);
    if (!jws || !data) return false;
    if (str(data.productId) !== p.productId ||
        str(data.appAccountToken).toLowerCase() !== p.userId.toLowerCase()) return false;
    const nativeSku = str(item?.productId || item?.productIdentifier || item?.sku);
    if (nativeSku && nativeSku !== p.productId) return false;
    const state = str(item?.purchaseState).toLowerCase();
    if (state === "pending" || state === "cancelled" || state === "canceled") return false;
    if (data.revocationDate || !Number.isFinite(Number(data.expiresDate)) || Number(data.expiresDate) <= Date.now()) return false;
    return true;
  });
}
function remove(s?: Subscription) {
  try { if (s?.remove) s.remove(); else s?.unsubscribe?.(); } catch { /* cleanup only */ }
}
async function recover(iap: Runtime, p: Params) {
  if (typeof iap.getPendingTransactionsIOS !== "function") return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      Promise.resolve().then(() => iap.getPendingTransactionsIOS!()),
      new Promise<undefined>(resolve => {timer = setTimeout(() => resolve(undefined), p.recoveryMs ?? 5000);}),
    ]);
    return match(value, p);
  } catch { return undefined; }
  finally { if (timer) clearTimeout(timer); }
}

function isCancellation(error: any) {
  const code = str(error?.code).toLowerCase().replace(/_/g,"-");
  return code === "user-cancelled" || code === "user-canceled" ||
    code === "e-user-cancelled" || code === "e-user-canceled";
}
export async function requestStoreKitSubscription(iap: Runtime, p: Params) {
  if (inFlight) throw new Error("An Apple purchase is already in progress.");
  if (typeof iap.requestPurchase !== "function" ||
      typeof iap.purchaseUpdatedListener !== "function" ||
      typeof iap.purchaseErrorListener !== "function") {
    throw new Error("The Apple purchase runtime is unavailable. Install the current TestFlight build.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.userId)) {
    throw new Error("Apple subscription requires a valid signed-in account.");
  }
  inFlight = true;
  const key = p.userId.toLowerCase() + ":" + p.productId;
  let update: Subscription | undefined, error: Subscription | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // First recover a previously completed but unfinished StoreKit transaction.
    // Do not launch a second purchase after an uncertain result in this session.
    const recovered = await recover(iap, p);
    if (recovered) {uncertain.delete(key); return recovered;}
    if (uncertain.has(key)) throw new Error(pendingMessage);
    return await new Promise<any>((resolve, reject) => {
      let settled = false;
      const finish = (failure: any, purchase?: any) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (purchase) { uncertain.delete(key); resolve(purchase); }
        else {
          if (isCancellation(failure)) uncertain.delete(key);
          reject(failure);
        }
      };
      const accept = (raw: any) => {
        const purchase = match(raw, p);
        if (purchase) finish(null, purchase);
      };
      const onError = (e: any) => {
        if (isCancellation(e)) finish(e);
        // A delayed transient error can precede delivery of the signed update.
        // Recover before reporting an uncertain failure; never relaunch purchase.
        else void recover(iap, p).then(value => finish(value ? null : e, value));
      };
      try {
        // One listener owner and exactly one modern API dispatch per attempt.
        update = iap.purchaseUpdatedListener(accept);
        error = iap.purchaseErrorListener(onError);
        if (settled) return;
        timer = setTimeout(() => {
          void recover(iap, p).then(value => finish(value ? null : new Error(pendingMessage), value));
        }, p.timeoutMs ?? 120000);
        uncertain.add(key);
        Promise.resolve(iap.requestPurchase({
          request: { apple: { sku: p.productId, appAccountToken: p.userId } },
          type: "subs",
        })).then(accept, onError);
      } catch (e) { onError(e); }
    });
  } finally {
    if (timer) clearTimeout(timer);
    remove(update); remove(error);
    inFlight = false;
  }
}
