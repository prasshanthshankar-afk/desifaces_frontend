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
  tf.ios.buildConfiguration = "Release";
  tf.env.DF_TESTFLIGHT_INTERNAL = "1";
  tf.env.EXPO_NO_DOTENV = "1";
  expected.submit["development-testflight"] = {ios: clone(oldEas.submit.production.ios)};
  assert.deepEqual(eas,expected);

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
