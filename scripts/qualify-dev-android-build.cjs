const { execFileSync } = require("node:child_process");
if (process.env.EAS_BUILD_PROFILE === "development-play-internal") {
  if (process.env.EAS_BUILD_PLATFORM !== "android") throw new Error("Android only profile");
  execFileSync(process.execPath, ["--test", "scripts/test-dev-android-profile.cjs", "scripts/test-december-native-parity.mjs", "scripts/test-storekit-subscription.mjs"], {stdio:"inherit"});
  console.log("DEV_ANDROID_STATIC_REGRESSION_GATE=PASS");
}
