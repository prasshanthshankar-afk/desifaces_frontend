import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../",import.meta.url));
const expected = process.argv[2];
const git = args => execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
if (!/^[a-f0-9]{40}$/.test(expected || "") || git(["rev-parse","HEAD"]) !== expected) {
  throw new Error("Provide the exact certified Git commit SHA.");
}
if (git(["status","--porcelain"])) throw new Error("The TestFlight source must be clean. No local source changes are uploaded.");
const profile = "development-testflight";
const eas = JSON.parse(readFileSync(new URL("../eas.json",import.meta.url),"utf8"));
const build = eas.build[profile];
if (build.node !== "24.24.0" || build.developmentClient !== false || build.ios.buildConfiguration !== "Release" ||
    build.distribution !== "store" || build.environment !== "development" ||
    build.env.DF_TESTFLIGHT_INTERNAL !== "1" ||
    build.env.EXPO_PUBLIC_DF_ENV !== "development" ||
    eas.submit[profile].ios.ascAppId !== "6770987492") {
  throw new Error("The guarded DEV TestFlight profile is not configured correctly.");
}
const env = {...process.env};
delete env.DF_NATIVE_VARIANT;
delete env.EAS_NO_VCS;
delete env.EAS_BUILD_GIT_COMMIT_HASH;
delete env.EAS_BUILD;
env.EXPO_NO_DOTENV = "1";
function run(command,args) {
  const result = spawnSync(command,args,{cwd:root,env,stdio:"inherit"});
  if(result.error) throw result.error;
  if(result.status!==0) process.exit(result.status??1);
}
console.log("TESTFLIGHT_GIT_SHA="+expected+"\nTESTFLIGHT_PROFILE="+profile+"\nTESTFLIGHT_TARGET=DEV / internal testing\nTESTFLIGHT_ASC_APP_ID=6770987492");
run(process.execPath,["--test","scripts/test-native-testflight.cjs","scripts/test-native-ui-refinement.cjs","scripts/test-december-native-parity.mjs","scripts/test-storekit-subscription.mjs"]);
console.log("TESTFLIGHT_PREFLIGHT=PASS");
console.log("Starting the EAS cloud build and TestFlight upload; no local Xcode/Metro.");
// Explicit submission profile, never select 'latest' or a production submission.
run("npx",["--yes","--package=node@24.24.0","--package=eas-cli@18.8.0","--","eas","build","--platform","ios","--profile",profile,
  "--auto-submit-with-profile",profile,"--message","DEV native UI "+expected.slice(0,12),"--no-wait"]);
