// Offline regression tests for the Android-only candidate. Never imports native
// expo-iap, makes an HTTP request, reads a device credential, or opens Play UI.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const PACKAGE = "ai.desifaces.app";
const ACCOUNT = "isolated-mock-account";
const CREDIT = "ai.desifaces.credits.1000";
const SUB = "ai.desifaces.pro.monthly";

function load(rel, dependencies, overrides = {}) {
  const source = fs.readFileSync(path.join(root, rel), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    exports, module: { exports }, require(name) {
      if (!Object.hasOwn(dependencies, name)) throw Error("Unexpected real dependency: " + name);
      return dependencies[name];
    },
    console: { log() {} }, setTimeout, clearTimeout, Date, ...overrides,
  }, { filename: rel });
  return exports;
}

const clone = value => JSON.parse(JSON.stringify(value));
function sampleProduct(id, type) {
  return { id, platform: "android", type, productStatusAndroid: "ok",
    ...(type === "subs" ? { subscriptionOfferDetailsAndroid: [
      { basePlanId: "wrong-plan", offerToken: "wrong-mock" },
      { basePlanId: id.endsWith(".yearly") ? "yearly" : "monthly", offerToken: "correct-mock" },
    ] } : { oneTimePurchaseOfferDetailsAndroid: [{ offerToken: "regular-mock" }] }) };
}
function samplePurchase(id, overrides = {}) {
  return { id: "mock-order", productId: id, ids: [id], purchaseToken: "mock-token-" + id,
    store: "google", platform: "android", packageNameAndroid: PACKAGE,
    purchaseState: "purchased", obfuscatedAccountIdAndroid: ACCOUNT,
    transactionDate: Date.now(), ...overrides };
}
function fixture(options = {}) {
  const updates = new Set(), errors = new Set(), calls = [], confirms = [];
  let auth = ACCOUNT, available = [], requestCount = 0, fetchCount = 0, initCount = 0;
  const api = {
    async apiCheckGoogleDevReadiness(p) {
      await api.assertGooglePurchaseAccount(p.expectedUserId);
      calls.push("dev-preflight");
      if (options.preflight) return options.preflight(p);
      return {ok:true, scope:"dev_catalog_and_verifier_preflight", environment:"development", package_name:PACKAGE,
        google_product_id:p.productId, base_plan_id:p.basePlanId || "", country_code:p.countryCode,
        currency:p.countryCode === "IN" ? "INR" : "USD", verification_mode:"google_api", test_purchase_only:true, settlement_verified:false};
    },
    async assertGooglePurchaseAccount(expected) {
      if (expected !== auth) throw Error("account changed");
    },
    async apiConfirmGoogleCreditsPurchase(p) {
      await api.assertGooglePurchaseAccount(p.expectedUserId);
      confirms.push(clone(p));
      if (options.confirm) return options.confirm(p, "in-app");
      return { ok: true, provider: "google_play", google_product_id: p.googleProductId,
        verification_mode: "google_api", consumption_state: "CONSUMED",
        granted_credits: Number(p.googleProductId.split(".").pop()) };
    },
    async apiConfirmGoogleSubscriptionPurchase(p) {
      await api.assertGooglePurchaseAccount(p.expectedUserId);
      confirms.push(clone(p));
      if (options.confirm) return options.confirm(p, "subs");
      const parts = p.googleProductId.split(".");
      return { ok: true, provider: "google_play", google_product_id: p.googleProductId,
        verification_mode: "google_api", acknowledgement_state: "ACKNOWLEDGED",
        entitlement_state: "active", base_plan_id: p.basePlanId,
        plan_code: parts[2] + "_" + parts[3] + "_v1" };
    },
  };
  const f = {
    calls, confirms, updates, errors,
    get initCount() { return initCount; }, get requestCount() { return requestCount; }, get fetchCount() { return fetchCount; },
    setAvailable(p) { available = p; }, setAuth(a) { auth = a; },
    emitPurchase(p) { for (const fn of [...updates]) fn(p); },
    emitError(e) { for (const fn of [...errors]) fn(e); },
  };
  const iap = {
    async initConnection() {
      ++initCount; calls.push("init");
      return options.init ? options.init(initCount) : true;
    },
    async fetchProducts({ skus, type }) {
      ++fetchCount; calls.push("fetch");
      assert.ok(type === "subs" || type === "in-app");
      return options.fetch ? options.fetch(skus, type, fetchCount) : skus.map(id => sampleProduct(id, type));
    },
    async getAvailablePurchases() { calls.push("read-owned"); return available; },
    purchaseUpdatedListener(fn) { updates.add(fn); return { remove() { updates.delete(fn); } }; },
    purchaseErrorListener(fn) { errors.add(fn); return { remove() { errors.delete(fn); } }; },
    async requestPurchase(payload) {
      requestCount++; calls.push(clone(payload));
      // Important: result returned by dispatch alone is never proof of purchase.
      assert.equal(updates.size, 1); assert.equal(errors.size, 1);
      if (options.request) return options.request(payload, f);
      const id = payload.request.google.skus[0];
      const purchase = samplePurchase(id);
      f.emitPurchase(purchase);
      f.emitPurchase(purchase); // duplicate listener event
      return [purchase];
    },
  };
  f.service = load("src/core/payments/googlePlayIap.ts", { "react-native": { Platform: { OS: options.platform || "android" } },
    "expo-iap": iap, "./paymentRailApi": api }, { process: { env: { ...(options.catalogOnly ? { EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY: "1" } : {}), ...(options.certification ? { EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION: "1", EXPO_PUBLIC_DF_ENV: options.environment || "development" } : {}) } }, ...(options.shortTimeout ? { setTimeout(fn) { return setTimeout(fn, 10); } } : {}) });
  f.credit = (overrides = {}) => f.service.purchaseGoogleCreditsPackAndConfirm({ productId: CREDIT, userId: ACCOUNT, ...overrides });
  f.sub = (overrides = {}) => f.service.purchaseGoogleSubscriptionAndConfirm({ productId: SUB, basePlanId: "monthly", userId: ACCOUNT, ...overrides });
  return f;
}

test("all 7 catalog items and all 4 exact base plans: read only", async () => {
  const f = fixture();
  const result = await f.service.inspectGooglePlayCatalog();
  assert.equal(result.credits.length, 3);
  assert.equal(result.subscriptions.length, 4);
  assert.ok([...result.credits, ...result.subscriptions].every(x => x.available));
  assert.equal(f.requestCount, 0); assert.equal(f.confirms.length, 0); assert.equal(f.initCount, 1);
});

test("credit then subscription and duplicate callback: shared connection, exact single dispatch and single server call", async () => {
  const f = fixture();
  await f.credit(); await f.sub();
  assert.equal(f.initCount, 1); assert.equal(f.requestCount, 2); assert.equal(f.confirms.length, 2);
  const [credit, sub] = f.calls.filter(c => typeof c === "object");
  assert.deepEqual(credit, { type:"in-app", request:{google:{skus:[CREDIT],obfuscatedAccountId:ACCOUNT,offerToken:"regular-mock"}}});
  assert.deepEqual(sub, { type:"subs",request:{google:{skus:[SUB],obfuscatedAccountId:ACCOUNT,subscriptionOffers:[{sku:SUB,offerToken:"correct-mock"}]}}});
  assert.equal(f.updates.size, 0); assert.equal(f.errors.size, 0);
  for (const p of f.confirms) { assert.equal(p.expectedUserId, ACCOUNT); assert.equal(p.packageName, PACKAGE); assert.ok(!p.rawPurchaseJson); }
});

test("query disconnect reproduces original log; one bounded reconnection and no extra purchase", async () => {
  const f = fixture({ fetch(ids, type, n) { if(n===1) throw Object.assign(Error("Billing client not ready"),{code:"query-product"}); return ids.map(id=>sampleProduct(id,type)); } });
  await f.sub(); assert.equal(f.initCount,2); assert.equal(f.fetchCount,2); assert.equal(f.requestCount,1);
});
test("second query failure stops after one reconnect, no dispatch", async () => {
  const f = fixture({ fetch(){ throw Object.assign(Error("Billing client not ready"),{code:"query-product"}); } });
  await assert.rejects(f.sub(),/not ready/); assert.equal(f.initCount,2); assert.equal(f.fetchCount,2); assert.equal(f.requestCount,0);
});
test("init false stops; later user operation may establish connection", async () => {
  const f = fixture({init:n=>n>1});
  await assert.rejects(f.credit(),/not ready/); assert.equal(f.requestCount,0);
  await f.credit(); assert.equal(f.initCount,2); assert.equal(f.requestCount,1);
});
test("unknown or wrong product never dispatches", async () => {
  const f=fixture({fetch:()=>[sampleProduct("wrong","in-app")]});
  await assert.rejects(f.credit(),/exact requested product/);assert.equal(f.requestCount,0);assert.equal(f.confirms.length,0);
});
test("unknown base plan and mismatched offer never dispatch", async () => {
  const f=fixture({fetch:()=>[{...sampleProduct(SUB,"subs"),subscriptionOfferDetailsAndroid:[{basePlanId:"yearly",offerToken:"x"}]}]});
  await assert.rejects(f.sub({basePlanId:"yearly"}),/canonical catalog/);
  await assert.rejects(f.sub(),/required active subscription base plan/);
  assert.equal(f.requestCount,0);
});
test("one-time offer unavailable or ambiguous fails before purchase", async () => {
  const f=fixture({fetch:()=>[{...sampleProduct(CREDIT,"in-app"),oneTimePurchaseOfferDetailsAndroid:[{offerId:"discount",offerToken:"x"}]}]});
  await assert.rejects(f.credit(),/unique regular/);assert.equal(f.requestCount,0);
});
test("non-disconnect catalog error is not retried", async()=> {
  const f=fixture({fetch(){throw Object.assign(Error("Item unavailable"),{code:"item-unavailable"});}});
  await assert.rejects(f.credit(),/Item unavailable/);assert.equal(f.fetchCount,1);assert.equal(f.requestCount,0);
});
test("dispatch return and foreign/mismatched/stale events are not confirmation; timeout blocks duplicate",async()=>{
  const f=fixture({shortTimeout:true,request(payload,f){const id=payload.request.google.skus[0];f.emitPurchase(samplePurchase(id,{obfuscatedAccountIdAndroid:"another"}));f.emitPurchase(samplePurchase(id,{packageNameAndroid:"other.package"}));f.emitPurchase(samplePurchase(SUB));f.emitPurchase(samplePurchase(id,{transactionDate:Date.now()-100000}));return [samplePurchase(id)];}});
  await assert.rejects(f.credit(),/did not confirm the purchase outcome/);
  assert.equal(f.requestCount,1);assert.equal(f.confirms.length,0);assert.equal(f.updates.size,0);assert.equal(f.errors.size,0);
  await assert.rejects(f.credit(),/previous Google Play purchase outcome/);assert.equal(f.requestCount,1);
});
test("pending purchase event cannot grant or open another purchase",async()=>{
  const f=fixture({request(payload,f){f.emitPurchase(samplePurchase(CREDIT,{purchaseState:"pending"}));return [];}});
  await assert.rejects(f.credit(),/pending or not active/);await assert.rejects(f.credit(),/previous Google Play purchase outcome/);
  assert.equal(f.requestCount,1);assert.equal(f.confirms.length,0);
});
test("cancel and unavailable native errors stop without alternate request signatures",async()=>{
  for(const code of ["user-cancelled","item-unavailable"]){
    const f=fixture({request(payload,f){f.emitError({code,message:code,productId:CREDIT});return [];}});
    await assert.rejects(f.credit(),e=>e.code===code);assert.equal(f.requestCount,1);assert.equal(f.confirms.length,0);
  }
});
test("purchase dispatch disconnect never retries or confirms",async()=>{
  const f=fixture({request(){throw Object.assign(Error("disconnected"),{code:"service-disconnected"});}});
  await assert.rejects(f.credit(),/disconnected/);assert.equal(f.requestCount,1);assert.equal(f.confirms.length,0);
});
test("existing exact owned token is restored without charging; wrong account fails closed",async()=>{
  const f=fixture();f.setAvailable([samplePurchase(CREDIT)]);await f.credit();assert.equal(f.requestCount,0);assert.equal(f.confirms.length,1);
  const g=fixture();g.setAvailable([samplePurchase(CREDIT,{obfuscatedAccountIdAndroid:"another"})]);await assert.rejects(g.credit(),/uniquely matched/);assert.equal(g.requestCount,0);assert.equal(g.confirms.length,0);
});
test("already-owned error recovers only read-only matching token",async()=>{
  const f=fixture({request(payload,f){f.setAvailable([samplePurchase(CREDIT)]);f.emitError({code:"already-owned",message:"already owned",productId:CREDIT});return [];}});
  await f.credit();assert.equal(f.requestCount,1);assert.equal(f.confirms.length,1);
});
test("concurrent buy+upgrade cannot launch overlapping Play purchase",async()=>{
  const f=fixture();
  const pending=f.credit();
  await assert.rejects(f.sub(),/billing operation is in progress/);
  await pending;assert.equal(f.requestCount,1);
});
test("changed app authentication after event blocks server confirmation",async()=>{
  const f=fixture({request(payload,f){f.setAuth("different-account");f.emitPurchase(samplePurchase(CREDIT));return [];}});
  await assert.rejects(f.credit(),/account changed/);assert.equal(f.confirms.length,0);
});
test("server response must be strict verified exact catalog/settlement; no second dispatch on failure",async()=>{
  const responses=[
    {ok:true,provider:"google_play",google_product_id:CREDIT,verification_mode:"payload_only",consumption_state:"CONSUMED",granted_credits:1000},
    {ok:true,provider:"google_play",google_product_id:SUB,verification_mode:"google_api",consumption_state:"CONSUMED",granted_credits:1000},
    {ok:true,provider:"google_play",google_product_id:CREDIT,verification_mode:"google_api",consumption_state:"NOT_CONSUMED",granted_credits:1000},
    {ok:true,provider:"google_play",google_product_id:CREDIT,verification_mode:"google_api",consumption_state:"CONSUMED",granted_credits:5000},
  ];
  for(const response of responses){const f=fixture({confirm:()=>response});await assert.rejects(f.credit(),/verified confirmation|finalization/);await assert.rejects(f.credit(),/previous Google Play purchase outcome/);assert.equal(f.requestCount,1);}
});
test("non-Android path refuses Google initialization",async()=>{
  const f=fixture({platform:"ios"});await assert.rejects(f.service.inspectGooglePlayCatalog(),/only available on Android/);assert.equal(f.initCount,0);
});
test("removed screen-owned Google hook and duplicated Android confirmation path",()=>{
  const s=fs.readFileSync(path.join(root,"src/features/pricing/TopUpScreen.tsx"),"utf8");
  const u=fs.readFileSync(path.join(root,"src/app/pricing/upgrade-confirm.tsx"),"utf8");
  assert.ok(!s.includes("useIAP("));assert.ok(!s.includes("apiConfirmGoogleCreditsPurchase("));
  assert.ok(s.includes("await purchaseGoogleCreditsPackAndConfirm("));
  assert.ok(u.includes("await purchaseGoogleSubscriptionAndConfirm("));
  assert.ok(!u.includes("await restoreGoogleSubscriptionAndConfirm("));
});
test("real confirmation adapter checks captured JWT account and never uses a different account fallback",async()=>{
  let token = "";
  const calls=[];
  const jwt = id => "header." + Buffer.from(JSON.stringify({sub:id})).toString("base64url") + ".mock-signature";
  const rail = load("src/core/payments/paymentRailApi.ts",{
    "@react-native-async-storage/async-storage":{getItem:async()=>"untrusted-fallback"},
    "../config/env":{PRICING_BASE:"https://mock.invalid"},
    "../auth/tokenStore":{tokenStore:{getAccess:async()=>token}},
  },{atob,process:{env:{}},fetch:async (url,init)=>{calls.push({url,init});return {ok:true,status:200,text:async()=>JSON.stringify({ok:true})};}});
  const payload={expectedUserId:ACCOUNT,googleProductId:CREDIT,purchaseToken:"mock-token",packageName:PACKAGE};
  token=jwt("different-account");await assert.rejects(rail.apiConfirmGoogleCreditsPurchase(payload),/account changed/);
  token="";await assert.rejects(rail.apiConfirmGoogleCreditsPurchase(payload),/account changed/);
  assert.equal(calls.length,0);
  token=jwt(ACCOUNT);await rail.apiConfirmGoogleCreditsPurchase(payload);assert.equal(calls.length,1);
  assert.equal(calls[0].init.headers["X-User-Id"],ACCOUNT);assert.equal(calls[0].init.headers.Authorization,"Bearer "+token);
  assert.equal(calls[0].url,"https://mock.invalid/api/payments/google/credits/confirm");
});

test("read-only catalog APK cannot dispatch or restore purchases", async () => {
  const f = fixture({catalogOnly: true});
  const result = await f.service.inspectGooglePlayCatalog();
  assert.equal(result.credits.length + result.subscriptions.length, 7);
  await assert.rejects(f.credit(), /read-only/);
  await assert.rejects(f.sub(), /read-only/);
  await assert.rejects(f.service.restoreGoogleCreditsPackAndConfirm({productId: CREDIT,userId: ACCOUNT}), /read-only/);
  await assert.rejects(f.service.restoreGoogleSubscriptionAndConfirm({productId: SUB,basePlanId:"monthly",userId:ACCOUNT}), /read-only/);
  assert.equal(f.requestCount,0); assert.equal(f.confirms.length,0); assert.ok(!f.calls.includes("read-owned"));
});


test("DEV certification requires successful preflight before any Play query or request", async () => {
  const f = fixture({certification:true});
  await f.credit({countryCode:"US",currency:"USD"});
  assert.equal(f.calls[0],"dev-preflight"); assert.equal(f.requestCount,1); assert.equal(f.confirms.length,1);
});
test("DEV verification unconfigured: no store dispatch, no confirmation", async () => {
  const f = fixture({certification:true, preflight:()=>{throw Error("google_play_iap_disabled");}});
  await assert.rejects(f.credit({countryCode:"US",currency:"USD"}),/google_play_iap_disabled/);
  assert.equal(f.initCount,0); assert.equal(f.requestCount,0); assert.equal(f.confirms.length,0);
});
test("DEV checkout rejects incomplete, wrong environment and incorrect identities before store access", async () => {
  for (const result of [{ok:true}, {ok:true,environment:"production"}, {ok:true,package_name:"wrong.app"}]) {
    const f=fixture({certification:true, preflight:()=>result});
    await assert.rejects(f.credit({countryCode:"US",currency:"USD"}),/preflight/);
    assert.equal(f.initCount,0); assert.equal(f.requestCount,0); assert.equal(f.confirms.length,0);
  }
});
test("DEV certification flag cannot open Play in production or catalog-only builds", async () => {
  const prod = fixture({certification:true,environment:"production"});
  await assert.rejects(prod.credit({countryCode:"US",currency:"USD"}),/Invalid DEV/);
  assert.equal(prod.requestCount,0); assert.ok(!prod.calls.includes("dev-preflight"));
  const cat = fixture({certification:true,catalogOnly:true});
  await assert.rejects(cat.credit(),/read-only/); assert.equal(cat.requestCount,0);
});
test("DEV certification exact subscription base plan and test region", async () => {
  const f=fixture({certification:true});
  await f.sub({countryCode:"IN",currency:"INR"}); assert.equal(f.requestCount,1);
  const g=fixture({certification:true});
  await assert.rejects(g.sub({countryCode:"IN",currency:"USD"}),/preflight/);
  assert.equal(g.requestCount,0);
});

test("DEV readiness rail is authenticated GET and rejects production before network",async()=>{
  const jwt = "e."+Buffer.from(JSON.stringify({sub:ACCOUNT})).toString("base64url")+".s";
  const calls=[];
  const make=base=>load("src/core/payments/paymentRailApi.ts",{
    "@react-native-async-storage/async-storage":{default:{getItem:async()=>null}},
    "../config/env":{PRICING_BASE:base},"../auth/tokenStore":{tokenStore:{getAccess:async()=>jwt}}
  },{process:{env:{}},atob,URLSearchParams,fetch:async(url,init)=>{calls.push({url,init});return {ok:true,text:async()=>'{"ok":true}'}}});
  const p={expectedUserId:ACCOUNT,productId:CREDIT,countryCode:"US"};
  await assert.rejects(make("https://api.desifaces.ai/pricing").apiCheckGoogleDevReadiness(p),/exact DEV/);
  assert.equal(calls.length,0);
  await make("https://dev-api.desifaces.ai/pricing").apiCheckGoogleDevReadiness(p);
  assert.equal(calls.length,1);assert.equal(calls[0].init.method,"GET");
  assert.equal(calls[0].init.headers.Authorization,"Bearer "+jwt);
  assert.equal(calls[0].url,"https://dev-api.desifaces.ai/pricing/api/payments/google/dev-readiness?product_id=ai.desifaces.credits.1000&base_plan_id=");
  assert.equal(calls[0].init.body,undefined);
});
