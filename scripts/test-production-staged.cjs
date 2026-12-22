const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {stripTypeScriptTypes} = require("node:module");
const {ensureToolchain}=require("./eas-testflight-toolchain.cjs");
const eas = require("../eas.json");
const staged=eas.build["production-staged"];
const cfg=env=>{const source=stripTypeScriptTypes(fs.readFileSync(path.join(__dirname,"../app.config.ts"),"utf8")).replace(/export default config;\s*$/, "result = config;");const ctx={process:{env},URL,result:null};vm.runInNewContext(source,ctx);return JSON.parse(JSON.stringify(ctx.result));};
test("staged production uses exact existing production configuration, identity and internal draft only",()=>{
  assert.deepEqual(cfg(staged.env),cfg(eas.build.production.env));
  assert.equal(staged.node,"24.24.0");assert.equal(staged.environment,"production");assert.equal(staged.distribution,"store");assert.equal(staged.developmentClient,false);assert.equal(staged.ios.buildConfiguration,"Release");assert.equal(staged.android.buildType,"app-bundle");
  assert.deepEqual(eas.submit["production-staged"],{ios:eas.submit.production.ios,android:{track:"internal",releaseStatus:"draft"}});
  assert.equal(cfg(staged.env).extra.DF_ENV,"production");assert.equal(cfg(staged.env).ios.bundleIdentifier,"ai.desifaces.app");assert.equal(cfg(staged.env).android.package,"ai.desifaces.app");
});
test("production staging pins npm and rejects every changed environment key before running npm",()=>{
 for(const platform of ["ios","android"]){const env={...staged.env,EAS_BUILD_PROFILE:"production-staged",EAS_BUILD_PLATFORM:platform};let npm="10.9.11";ensureToolchain({env,nodeVersion:"v24.24.0",run:args=>{if(args[0]==="--version")return npm;assert.deepEqual(args,["install","--global","npm@11.21.3","--ignore-scripts","--no-audit","--no-fund"]);npm="11.21.3";},log:()=>{}});assert.equal(npm,"11.21.3");
 for(const key of Object.keys(staged.env))assert.throws(()=>ensureToolchain({env:{...env,[key]:"WRONG"},nodeVersion:"v24.24.0",run:()=>{throw Error("must not run")}}),/Invalid staged production setting/);
 assert.throws(()=>ensureToolchain({env,nodeVersion:"v20.20.0",run:()=>{throw Error("must not run")}}),/Unexpected TestFlight Node/);
 }
 if(process.env.EAS_BUILD_PROFILE==="production-staged")for(const [key,val] of Object.entries(staged.env))assert.equal(process.env[key],val,key);
});
