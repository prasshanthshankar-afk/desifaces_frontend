const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const userId = "5b093017-a3d3-401b-8cdd-015df25eff11";
const walletId = "33333333-3333-4333-8333-333333333333";
const productId = "ai.desifaces.credits.5000";

function compile(file, requireModule) {
  const exports = {};
  const js = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  vm.runInNewContext(js, { exports, require: requireModule, console, setTimeout, clearTimeout });
  return exports;
}
const country = compile("src/core/payments/applePurchaseCountry.ts", () => {throw Error("unexpected require")});
function purchase(overrides = {}) {
  return {
    id: "1234567", transactionId: "1234567", productId,
    purchaseToken: "signed.storekit.transaction", appAccountToken: userId.toUpperCase(),
    countryCodeIOS: "USA", storefrontCountryCodeIOS: "USA", currencyCodeIOS: "USD",
    environmentIOS: "Sandbox", purchaseState: "purchased", ...overrides,
  };
}
function setup(purchases, opts = {}) {
  const calls = { request: 0, finish: 0, confirm: [], init: 0, pending: 0 };
  const native = {
    initConnection: async () => { calls.init++; },
    getPendingTransactionsIOS: async () => { calls.pending++; return purchases; },
    requestPurchase: async () => { calls.request++; throw Error("unexpected purchase sheet"); },
    finishTransaction: async ({ isConsumable }) => {
      assert.equal(isConsumable, true);
      calls.finish++;
    },
  };
  const paymentApi = {
    apiConfirmAppleCreditsPurchase: async payload => {
      calls.confirm.push(payload);
      if (opts.error) throw Error(opts.error);
      return {ok: true, provider: "apple_iap", apple_product_id: productId,
        granted_credits: 5000, wallet_order_id: walletId, ...opts.response};
    },
  };
  const app = compile("src/core/payments/appleIap.ts", id => ({
    "react-native": { Platform: { OS: opts.platform || "ios" } },
    "./apiPayments": paymentApi,
    "./applePurchaseCountry": country,
    "expo-iap": native,
  })[id] || (() => {throw Error("unexpected require " + id)})());
  return {app, calls};
}
const recover = app => app.recoverAppleCreditPurchasesAndConfirm({userId, countryCode: "US", currency: "USD"});
test("global storefront names normalize without leaking malformed country headers", () => {
  for (const [raw, expected] of [["USA","US"],["IND","IN"],["GBR","GB"],["CAN","CA"],["JPN","JP"],["AUS","AU"],["ZAF","ZA"],["DEU","DE"],["  brA ","BR"],["us","US"],["SGP","SG"]]) {
    assert.equal(country.resolveApplePurchaseCountryCode(raw, "US"), expected);
  }
  for (const raw of ["", "foo", "unknown", null, {}, "constructor", "ZZZ"]) {
    assert.equal(country.resolveApplePurchaseCountryCode(raw, "IN"), "IN");
    assert.equal(country.resolveApplePurchaseCountryCode(raw, "invalid"), undefined);
  }
});
test("recover unfinished 5000 pack; pass ISO2 and preserve storefront; no new purchase", async () => {
  const {app, calls} = setup([purchase(), purchase()]); // duplicated native result
  const r = await recover(app);
  assert.equal(r.recoveredCount, 1);
  assert.equal(r.recoveredCredits, 5000);
  assert.equal(calls.confirm.length, 1);
  assert.equal(calls.confirm[0].countryCode, "US");
  assert.equal(calls.confirm[0].storefront, "USA");
  assert.equal(calls.confirm[0].transactionId, "1234567");
  assert.equal(calls.finish, 1);
  assert.equal(calls.request, 0);
});
test("no unfinished items does not confirm or start purchase", async () => {
  const {app, calls} = setup([]);
  assert.equal((await recover(app)).recoveredCount, 0);
  assert.equal(calls.confirm.length + calls.finish + calls.request, 0);
});
test("missing or mismatched account token, unpurchased/revoked and missing ID fail closed", async () => {
  const {app, calls} = setup([
    purchase({appAccountToken: null}), purchase({appAccountToken: "other-user"}),
    purchase({purchaseState: "pending"}), purchase({revocationDateIOS: 12345}),
    purchase({id: "", transactionId: ""}), purchase({purchaseToken: null}),
  ]);
  assert.equal((await recover(app)).blockedCount, 6);
  assert.equal(calls.confirm.length + calls.finish + calls.request, 0);
});
test("subscriptions are not processed as consumable credit purchases", async () => {
  const {app, calls} = setup([purchase({productId: "ai.desifaces.pro.monthly"})]);
  assert.equal((await recover(app)).recoveredCount, 0);
  assert.equal(calls.confirm.length + calls.finish, 0);
});
test("HTTP 400 leaves StoreKit transaction unfinished", async () => {
  const {app, calls} = setup([purchase()], {error: "invalid X-Country-Code"});
  await assert.rejects(recover(app), /invalid X-Country-Code/);
  assert.equal(calls.confirm.length, 1);
  assert.equal(calls.finish + calls.request, 0);
});
for (const response of [{wallet_order_id: null},{granted_credits: 1000},{ok:false},{apple_product_id:"other"},{provider:"stripe"}]) {
  test("non-authoritative acknowledgement does not finish: "+JSON.stringify(response), async () => {
    const {app, calls} = setup([purchase()], {response});
    await assert.rejects(recover(app), /awaiting credit confirmation/);
    assert.equal(calls.finish + calls.request, 0);
  });
}
test("Android and web never call Apple pending recovery", async () => {
  for (const platform of ["android","web"]) {
    const {app,calls}=setup([purchase()],{platform});
    assert.equal((await recover(app)).recoveredCount,0);
    assert.equal(calls.pending+calls.init+calls.request+calls.confirm.length+calls.finish,0);
  }
});
test("all Apple confirmation paths normalize country; native top-up recovers before purchase", () => {
  const source = read("src/core/payments/appleIap.ts");
  assert.equal(source.match(/countryCode: resolveApplePurchaseCountryCode\(normalized.countryCode, params.countryCode\)/g).length,3);
  const screen = read("src/features/pricing/TopUpScreen.tsx");
  const start = screen.indexOf("const startTopup =");
  const check = screen.indexOf("const recovered = await recoverAppleTopups()",start);
  const request = screen.indexOf("await purchaseAppleCreditsPackAndConfirm",start);
  assert.ok(check > start && request > check);
  assert.match(screen.slice(check,request), /recovered\.recoveredCount \|\| recovered\.blockedCount/);
  assert.match(screen, /Recover unfinished Apple purchase/);
  assert.match(screen, /await refreshAfterTopup\(\)/);
});
