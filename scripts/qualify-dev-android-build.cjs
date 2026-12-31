const { execFileSync } = require("node:child_process");
if (process.env.EAS_BUILD_PROFILE === "development-play-internal") {
  if (process.env.EAS_BUILD_PLATFORM !== "android") throw new Error("Android only profile");
  execFileSync(process.execPath, ["--test", "scripts/test-dev-android-profile.cjs", "scripts/test-december-native-parity.mjs", "scripts/test-storekit-subscription.mjs"], {stdio:"inherit"});
  console.log("DEV_ANDROID_STATIC_REGRESSION_GATE=PASS");
}

if (process.env.EAS_BUILD_PROFILE === "production-staged") {
  execFileSync(process.execPath, ["--test", "scripts/test-dev-android-profile.cjs", "scripts/test-december-native-parity.mjs", "scripts/test-storekit-subscription.mjs", "scripts/test-production-staged.cjs"], {stdio:"inherit"});
  console.log("PRODUCTION_STAGED_STATIC_REGRESSION_GATE=PASS");
}


if (process.env.EAS_BUILD_PROFILE === "development-android-catalog-apk") {
  if (process.env.EAS_BUILD_PLATFORM !== "android") throw new Error("Android only profile");
  if (process.env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY !== "1") throw new Error("Catalog APK must be read-only");
  execFileSync(process.execPath, ["--test", "scripts/test-dev-android-profile.cjs", "scripts/test-december-native-parity.mjs", "scripts/test-storekit-subscription.mjs", "scripts/test-android-billing-connection.cjs"], {stdio:"inherit"});
  console.log("DEV_ANDROID_CATALOG_APK_GATE=PASS");
}

if (process.env.EAS_BUILD_PROFILE === "development-android-payment-certification-apk") {
  if (process.env.EAS_BUILD_PLATFORM !== "android" || process.env.EXPO_PUBLIC_DF_ENV !== "development" ||
      process.env.EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION !== "1" || process.env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY !== "0") throw new Error("Invalid DEV payment certification profile");
  execFileSync(process.execPath, ["--test", "scripts/test-dev-android-profile.cjs", "scripts/test-december-native-parity.mjs", "scripts/test-storekit-subscription.mjs", "scripts/test-android-billing-connection.cjs"], {stdio:"inherit"});
  console.log("DEV_ANDROID_PAYMENT_CERTIFICATION_STATIC_GATE=PASS");
}
