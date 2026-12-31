const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const crypto = require("node:crypto");
const vm = require("node:vm");
const {stripTypeScriptTypes} = require("node:module");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const read = p => fs.readFileSync(path.join(root,p));
const gitBlob = p => { const b=read(p); return crypto.createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"); };
const config=JSON.parse(read("eas.json"));
const tf=config.build["development-testflight"];
const android=config.build["development-play-internal"];
const {ensureToolchain}=require("./eas-testflight-toolchain.cjs");
const exactConfig = env => {
  const source=stripTypeScriptTypes(read("app.config.ts").toString("utf8")).replace(/export default config;\s*$/, "result = config;");
  const context={process:{env},URL,result:null};
  vm.runInNewContext(source,context);
  return JSON.parse(JSON.stringify(context.result));
};
test("Android store bundle mirrors exact TestFlight DEV env and iOS app source remains untouched",()=>{
  assert.equal(gitBlob("app.config.ts"),"c97b2bf5b1fd9dcf0cc7edb53a62e4242326fcaf");
  assert.equal(gitBlob("package-lock.json"),"53189511cd606c481f919a9917fe2c960ffbd562");
  const expected=JSON.parse(JSON.stringify(tf));
  delete expected.ios;
  expected.env.DF_NATIVE_VARIANT="production";
  expected.android={buildType:"app-bundle",image:"ubuntu-24.04-jdk-17-ndk-r27b-sdk-55"};
  assert.deepEqual(android,expected);
  assert.deepEqual(config.submit["development-play-internal"],{android:{track:"internal",releaseStatus:"draft"}});
  const revision="a".repeat(40);
  const env={EAS_BUILD:"true",EAS_BUILD_GIT_COMMIT_HASH:revision};
  const a=exactConfig({...android.env,...env});
  const b=exactConfig({...tf.env,...env});
  assert.deepEqual(a,b);
  assert.equal(a.android.package,"ai.desifaces.app");
  assert.equal(a.extra.DF_ENV,"development");
  assert.throws(()=>exactConfig({...android.env,...env,EXPO_PUBLIC_PRICING_BASE_URL:"https://api.desifaces.ai/pricing"}),/Invalid DEV/);
  assert.throws(()=>exactConfig({...android.env,...env,DF_NATIVE_VARIANT:"development"}),/store app identity/);
  if(process.env.EAS_BUILD_PROFILE==="development-play-internal"){
    assert.equal(process.env.EAS_BUILD_PLATFORM,"android");
    for(const [k,v] of Object.entries(android.env)) assert.equal(process.env[k],v,k);
  }
});
test("Android pins exact npm and Node; rejects wrong platform and production; production hook remains no-op",()=>{
  const env={...android.env,EAS_BUILD_PROFILE:"development-play-internal",EAS_BUILD_PLATFORM:"android"};
  const run=a=>{assert.deepEqual(a,["--version"]);return "11.21.3\n"};
  ensureToolchain({env,nodeVersion:"v24.24.0",run,log:()=>{}});
  for(const changes of [{EAS_BUILD_PLATFORM:"ios"},{EXPO_PUBLIC_DF_ENV:"production"},{DF_NATIVE_VARIANT:"development"}])
    assert.throws(()=>ensureToolchain({env:{...env,...changes},nodeVersion:"v24.24.0",run}),/outside the DEV/);
  ensureToolchain({env:{EAS_BUILD_PROFILE:"production"},run:()=>{throw Error("must be no-op")}});
});

test("catalog APK uses existing DEV app identity and endpoints, no auto-increment or submit profile",()=>{
  const p=config.build["development-android-catalog-apk"];
  assert.equal(p.extends,"development-play-internal");
  assert.equal(p.autoIncrement,false);
  assert.equal(p.distribution,"internal");
  assert.equal(p.android.buildType,"apk");
  assert.equal(p.android.image,android.android.image);
  assert.deepEqual(p.env,{EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY:"1"});
  assert.equal(config.submit["development-android-catalog-apk"],undefined);
  const env={...android.env,...p.env,EAS_BUILD_PROFILE:"development-android-catalog-apk",EAS_BUILD_PLATFORM:"android"};
  const run=a=>{assert.deepEqual(a,["--version"]);return "11.21.3\n"};
  ensureToolchain({env,nodeVersion:"v24.24.0",run,log:()=>{}});
  assert.throws(()=>ensureToolchain({env:{...env,EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY:"0"},nodeVersion:"v24.24.0",run,log:()=>{}}),/Catalog-only/);
  assert.throws(()=>ensureToolchain({env:{...env,EXPO_PUBLIC_API_BASE_URL:"https://api.desifaces.ai"},nodeVersion:"v24.24.0",run,log:()=>{}}),/Invalid DEV catalog/);
  const a=exactConfig({...env,EAS_BUILD:"true",EAS_BUILD_GIT_COMMIT_HASH:"a".repeat(40)});
  assert.equal(a.android.package,"ai.desifaces.app"); assert.equal(a.extra.DF_ENV,"development");
});


test("payment certification APK is isolated DEV, no auto increment or submission, exact config and guards",()=>{
  const p=config.build["development-android-payment-certification-apk"];
  assert.equal(p.extends,"development-play-internal"); assert.equal(p.autoIncrement,false);
  assert.equal(p.android.buildType,"apk"); assert.equal(p.distribution,"internal");
  assert.deepEqual(p.env,{EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY:"0",EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION:"1"});
  assert.equal(config.submit["development-android-payment-certification-apk"],undefined);
  const env={...android.env,...p.env,EAS_BUILD_PROFILE:"development-android-payment-certification-apk",EAS_BUILD_PLATFORM:"android"};
  const run=a=>{assert.deepEqual(a,["--version"]);return "11.21.3\n"};
  ensureToolchain({env,nodeVersion:"v24.24.0",run,log:()=>{}});
  for(const changes of [{EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION:"0"},{EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY:"1"},{EXPO_PUBLIC_PRICING_BASE_URL:"https://api.desifaces.ai/pricing"}])
    assert.throws(()=>ensureToolchain({env:{...env,...changes},nodeVersion:"v24.24.0",run,log:()=>{}}),/Invalid DEV payment certification/);
  const a=exactConfig({...env,EAS_BUILD:"true",EAS_BUILD_GIT_COMMIT_HASH:"a".repeat(40)});
  assert.equal(a.android.package,"ai.desifaces.app"); assert.equal(a.extra.DF_ENV,"development");
});
