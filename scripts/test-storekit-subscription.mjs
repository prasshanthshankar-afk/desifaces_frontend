import test from "node:test";
import assert from "node:assert/strict";
import { requestStoreKitSubscription } from "../src/core/payments/storeKitSubscription.ts";

const productId="ai.desifaces.pro.monthly";
const account = n => "00000000-0000-4000-8000-"+String(n).padStart(12,"0");
// Normal success cases must not depend on a millisecond-scale wall-clock
// race on a busy CI runner. Only tests explicitly exercising the timeout
// use a short timeout, and those never schedule competing success timers.
const p = n => ({productId,userId:account(n),timeoutMs:10000,recoveryMs:5000});
const timeoutParams = n => ({...p(n),timeoutMs:30});
function deferred() {
  let resolve;
  const promise = new Promise(r => {resolve=r;});
  return {promise,resolve};
}
function purchase(params, changes={}) {
  const data={productId:params.productId,appAccountToken:params.userId,expiresDate:Date.now()+600000,...changes};
  return {productId:data.productId,purchaseToken:"eyJhbGciOiJFUzI1NiJ9."+Buffer.from(JSON.stringify(data)).toString("base64url")+".fixture"};
}
function runtime(action, pending=()=>[]) {
  let update,error,requests=0,removed=0;
  const iap={
    purchaseUpdatedListener: cb=>{update=cb;return {remove:()=>{removed++;update=null}}},
    purchaseErrorListener: cb=>{error=cb;return {remove:()=>{removed++;error=null}}},
    getPendingTransactionsIOS: async()=>pending(),
    requestPurchase: async req=>{
      requests++;
      assert.equal(req.type,"subs");
      assert.ok(req.request.apple.appAccountToken);
      assert.equal(req.request.apple.sku,productId);
      return action({update:v=>update?.(v),error:e=>error?.(e)},req);
    }
  };
  return {iap,requests:()=>requests,removed:()=>removed};
}
test("dispatch acknowledgement is not a purchase; wait for matching signed event",async()=>{
  const params=p(1),good=purchase(params);
  const dispatched=deferred();
  const r=runtime(callbacks=>{dispatched.resolve(callbacks);return null;});
  const pending=requestStoreKitSubscription(r.iap,params);
  let settled=false;
  void pending.then(()=>{settled=true;},()=>{settled=true;});
  const {update}=await dispatched.promise;
  // Give the dispatch acknowledgement's promise continuation a full turn.
  // A null/dispatch-only response must not resolve the purchase.
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(settled,false);
  update(good);
  assert.equal(await pending,good);
  assert.equal(r.requests(),1);assert.equal(r.removed(),2);
});
test("accept valid signed direct result even if event is absent",async()=>{
  const params=p(2),good=purchase(params);
  const r=runtime(()=>[good]);
  assert.equal(await requestStoreKitSubscription(r.iap,params),good);
  assert.equal(r.requests(),1);assert.equal(r.removed(),2);
});
test("ignore wrong product, wrong account, pending state, expired receipt and duplicate callback",async()=>{
  const params=p(3),good=purchase(params);
  const r=runtime(({update})=>{
    update(purchase(params,{productId:"wrong"}));
    update(purchase(params,{appAccountToken:account(90)}));
    update({...good,purchaseState:"pending"});
    update(purchase(params,{expiresDate:Date.now()-1000}));
    queueMicrotask(()=>{update(good);update(good)});
    return {ok:true};
  });
  assert.equal(await requestStoreKitSubscription(r.iap,params),good);
  assert.equal(r.requests(),1);assert.equal(r.removed(),2);
});
test("recover unfinished purchase before any store request",async()=>{
  const params=p(4),good=purchase(params);
  const r=runtime(()=>{throw Error("must not dispatch")},()=>[good]);
  assert.equal(await requestStoreKitSubscription(r.iap,params),good);
  assert.equal(r.requests(),0);
});
test("timeout recovers late signed transaction without dispatching twice",async()=>{
  const params=timeoutParams(5),good=purchase(params);
  let calls=0;
  const r=runtime(()=>null,()=> ++calls===1 ? [] : [good]);
  assert.equal(await requestStoreKitSubscription(r.iap,params),good);
  assert.equal(r.requests(),1);assert.equal(r.removed(),2);
});
test("unresolved timeout does not relaunch purchase; later recovery succeeds",async()=>{
  const params=timeoutParams(6),good=purchase(params);
  let ready=false;
  const r=runtime(()=>null,()=>ready?[good]:[]);
  await assert.rejects(requestStoreKitSubscription(r.iap,params),/has not confirmed/);
  await assert.rejects(requestStoreKitSubscription(r.iap,params),/has not confirmed/);
  assert.equal(r.requests(),1);
  ready=true;
  assert.equal(await requestStoreKitSubscription(r.iap,params),good);
  assert.equal(r.requests(),1);
});
test("user cancellation cleans listeners and permits an intentional retry",async()=>{
  const params=p(7),good=purchase(params);
  const r=runtime(({error})=>{error({code:"user-cancelled"});return null;});
  await assert.rejects(requestStoreKitSubscription(r.iap,params),e=>e.code==="user-cancelled");
  const r2=runtime(()=>good);
  assert.equal(await requestStoreKitSubscription(r2.iap,params),good);
  assert.equal(r.removed(),2);
});
test("concurrent requests are blocked",async()=>{
  const params=p(8),good=purchase(params);
  const dispatched=deferred();
  const r=runtime(callbacks=>{dispatched.resolve(callbacks);return null;});
  const first=requestStoreKitSubscription(r.iap,params);
  const {update}=await dispatched.promise;
  await assert.rejects(requestStoreKitSubscription(r.iap,p(9)),/already in progress/);
  update(good);
  assert.equal(await first,good);assert.equal(r.requests(),1);
});

test("actual subscription service sends verified-candidate JWS to backend before StoreKit finish", async () => {
  const { readFileSync } = await import("node:fs");
  const { stripTypeScriptTypes } = await import("node:module");
  const asModule = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  const sourceURL = new URL("../src/core/payments/appleIap.ts",import.meta.url);
  let source = stripTypeScriptTypes(readFileSync(sourceURL,"utf8"));
  const api = asModule("export const apiConfirmAppleSubscriptionPurchase = params => globalThis.__storekitTestBackend(params);");
  const native = asModule('export const Platform = { OS: "ios" };');
  source=source.replace('"react-native"',JSON.stringify(native))
    .replace('"./apiPayments"',JSON.stringify(api))
    .replace('"./storeKitSubscription"',JSON.stringify(new URL("../src/core/payments/storeKitSubscription.ts",import.meta.url).href));
  const service=await import(asModule(source));
  for (const n of [10,11]) {
    const params=p(n), good=purchase(params), timeline=[];
    const r=runtime(()=>good);
    const mocked={
      ...r.iap,
      initConnection:async()=>true,
      fetchProducts:async()=>[{id:productId}],
      finishTransaction:async ({purchase,isConsumable})=>{
        assert.equal(purchase,good); assert.equal(isConsumable,false); timeline.push("finish");
      },
    };
    globalThis.__storekitTestBackend=async req=>{
      timeline.push("backend");
      assert.equal(req.signedTransactionInfo,good.purchaseToken);
      assert.equal(req.appleProductId,productId);
      assert.equal(req.appAccountToken,params.userId);
      if(n===11) throw Error("Backend rejected receipt");
      return {status:"confirmed"};
    };
    try {
      const result=service.purchaseAppleSubscriptionAndConfirm({productId,userId:params.userId,runtime:mocked});
      if(n===10) {
        assert.deepEqual(await result,{status:"confirmed"});
        assert.deepEqual(timeline,["backend","finish"]);
      } else {
        await assert.rejects(result,/Backend rejected receipt/);
        assert.deepEqual(timeline,["backend"]);
      }
      assert.equal(r.requests(),1);
    } finally { delete globalThis.__storekitTestBackend; }
  }
});
