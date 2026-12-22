const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const cp = require("node:child_process");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const base = "c7e4323b5b97722a2846a53f604f74ffd2bfef6c";
const sha = "a".repeat(40);
const read = p => fs.readFileSync(path.join(root,p),"utf8");
const old = p => cp.execFileSync("git",["show",base+":"+p],{cwd:root,encoding:"utf8"});
const eas = JSON.parse(read("eas.json"));
const oldEas = JSON.parse(old("eas.json"));
const clone = value => JSON.parse(JSON.stringify(value));

function evaluate(source, env, requireModule = undefined, dev = false) {
  const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
  const context = { exports: {}, process: { env }, URL, __DEV__:dev, require:requireModule };
  vm.runInNewContext(js,context);
  return clone(context.exports);
}
function config(profile, envOverrides = {}, current = true) {
  const profileEnv = (current ? eas : oldEas).build[profile].env;
  return evaluate(current ? read("app.config.ts") : old("app.config.ts"),{...profileEnv,...envOverrides}).default;
}

function verifyBuildIsolation() {
  // Every existing profile and production submission field stays byte-for-byte
  // equivalent except the explicitly permitted TestFlight profile settings.
  const expected = clone(oldEas);
  const tf = expected.build["development-testflight"];
  tf.developmentClient = false;
  tf.node = "24.24.0";
  tf.ios.buildConfiguration = "Release";
  tf.env.DF_TESTFLIGHT_INTERNAL = "1";
  tf.env.EXPO_NO_DOTENV = "1";
  expected.submit["development-testflight"] = {ios: clone(oldEas.submit.production.ios)};
  const androidDev = clone(tf);
  delete androidDev.ios;
  androidDev.env.DF_NATIVE_VARIANT = "production";
  androidDev.android = {buildType:"app-bundle",image:"ubuntu-24.04-jdk-17-ndk-r27b-sdk-55"};
  expected.build["development-play-internal"] = androidDev;
  expected.submit["development-play-internal"] = {android:{track:"internal",releaseStatus:"draft"}};
  const staged = clone(expected.build.production);
  staged.node = "24.24.0";
  staged.distribution = "store";
  staged.developmentClient = false;
  staged.ios.buildConfiguration = "Release";
  staged.android = clone(androidDev.android);
  Object.assign(staged.env,{EXPO_NO_DOTENV:"1",DF_TESTFLIGHT_INTERNAL:"0",DF_NATIVE_VARIANT:"production"});
  expected.build["production-staged"] = staged;
  expected.submit["production-staged"] = {ios:clone(expected.submit.production.ios),android:{track:"internal",releaseStatus:"draft"}};
  assert.deepEqual(eas,expected);
  assert.deepEqual(config("production-staged"),config("production"));

  // Evaluate the entire generated app config, including bundle IDs, plugins,
  // EAS project ID, API endpoints and permissions, not just individual keys.
  for (const p of ["production","development","preview"]) {
    const overrides = p==="development"?{DF_NATIVE_VARIANT:"development"}:{};
    assert.deepEqual(config(p,overrides),config(p,overrides,false),p+" config changed");
  }
  const production = config("production",{EAS_BUILD:"true",EAS_BUILD_GIT_COMMIT_HASH:sha});
  assert.equal(production.extra.DF_TESTFLIGHT_INTERNAL,undefined);
  assert.equal(production.extra.NATIVE_UI_REVISION,undefined);

  const tfConfig = config("development-testflight",{EAS_BUILD:"true",EAS_BUILD_GIT_COMMIT_HASH:sha});
  const expectedTf = config("development-testflight",{},false);
  expectedTf.name = "desifaces Dev";
  expectedTf.extra.DF_TESTFLIGHT_INTERNAL = true;
  expectedTf.extra.NATIVE_UI_REVISION = sha;
  assert.deepEqual(tfConfig,expectedTf);
  assert.equal(tfConfig.ios.bundleIdentifier,production.ios.bundleIdentifier);
  assert.equal(tfConfig.extra.DF_ENV,"development");
}
module.exports = {verifyBuildIsolation};
if (require.main === module) {
  test("standalone TestFlight uses existing iOS identity and DEV endpoints; all other configurations unchanged", verifyBuildIsolation);
  test("TestFlight fails closed for production endpoints, local-dev identity, or absent cloud revision",()=>{
    assert.throws(()=>config("development-testflight",{EXPO_PUBLIC_DF_ENV:"production"}),/DEV TestFlight/);
    assert.throws(()=>config("development-testflight",{EXPO_PUBLIC_PRICING_BASE_URL:"https://api.desifaces.ai/pricing"}),/PRICING/);
    assert.throws(()=>config("development-testflight",{EXPO_PUBLIC_BILLING_RETURN_URL_BASE:"https://web.desifaces.ai/app/billing"}),/billing return/);
    assert.throws(()=>config("development-testflight",{DF_NATIVE_VARIANT:"development"}),/store app identity/);
    assert.throws(()=>config("development-testflight",{EAS_BUILD:"true"}),/Git revision/);
  });
  test("release build exposes revision only for development TestFlight; production and debug behavior preserved",()=>{
    const code=read("src/core/diagnostics/nativeUiRevision.ts");
    const check=(extra,dev,env={})=>evaluate(code,env,mod=>{
      assert.equal(mod,"expo-constants");return {expoConfig:{extra}};
    },dev).nativeUiRevision;
    assert.equal(check({DF_ENV:"development",DF_TESTFLIGHT_INTERNAL:true,NATIVE_UI_REVISION:sha},false),sha);
    assert.equal(check({DF_ENV:"production",DF_TESTFLIGHT_INTERNAL:true,NATIVE_UI_REVISION:sha},false),undefined);
    assert.equal(check({DF_ENV:"development",DF_TESTFLIGHT_INTERNAL:false,NATIVE_UI_REVISION:sha},false),undefined);
    assert.equal(check({},false,{EXPO_PUBLIC_DF_NATIVE_REVISION:sha}),undefined);
    assert.equal(check({},true,{EXPO_PUBLIC_DF_NATIVE_REVISION:sha}),sha);
  });
  test("authentication tokens are already isolated by DEV and production environment",()=>{
    assert.match(read("src/core/auth/tokenStore.ts"),/const prefix = DF_IS_DEV \? "dev_" : "";/);
    assert.equal(read("src/core/auth/tokenStore.ts"),old("src/core/auth/tokenStore.ts"));
  });
}

if (require.main === module) {
  const {ensureToolchain} = require("./eas-testflight-toolchain.cjs");
  const env = {EAS_BUILD_PROFILE:"development-testflight",EAS_BUILD_PLATFORM:"ios",EXPO_PUBLIC_DF_ENV:"development",DF_TESTFLIGHT_INTERNAL:"1"};
  test("certified lockfile is unchanged and exact DEV cloud Node pinned",()=>{
    assert.equal(cp.execFileSync("git",["hash-object","package-lock.json"],{cwd:root,encoding:"utf8"}).trim(),"53189511cd606c481f919a9917fe2c960ffbd562");
    assert.equal(eas.build["development-testflight"].node,"24.24.0");
    assert.equal(JSON.parse(read("package.json")).scripts["eas-build-pre-install"],"node scripts/eas-testflight-toolchain.cjs");
  });
  test("DEV cloud toolchain verifies npm 11, is a no-op in production and rejects wrong Node/environment",()=>{
    const run = a => {assert.deepEqual(a,["--version"]);return "11.21.3\n";};
    ensureToolchain({env,nodeVersion:"v24.24.0",run,log:()=>{}});
    ensureToolchain({env:{EAS_BUILD_PROFILE:"production"},run:()=>{throw Error("production must be a no-op");}});
    assert.throws(()=>ensureToolchain({env,nodeVersion:"v20.20.0",run}),/Unexpected TestFlight Node/);
    assert.throws(()=>ensureToolchain({env:{...env,EXPO_PUBLIC_DF_ENV:"production"},nodeVersion:"v24.24.0",run}),/outside the DEV/);
  });
  test("DEV cloud toolchain repairs npm only on its disposable runner, then verifies exact version",()=>{
    let version="10.9.11", installed=false;
    const run = a => {
      if (a[0]==="--version") return version;
      assert.deepEqual(a,["install","--global","npm@11.21.3","--ignore-scripts","--no-audit","--no-fund"]);
      installed=true;version="11.21.3";
    };
    ensureToolchain({env,nodeVersion:"v24.24.0",run,log:()=>{}});
    assert.ok(installed);
  });
}
