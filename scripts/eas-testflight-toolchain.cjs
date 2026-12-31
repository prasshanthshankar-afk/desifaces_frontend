const { execFileSync } = require("node:child_process");

const NODE = "v24.24.0";
const NPM = "11.21.3";

function ensureToolchain({
  env = process.env,
  nodeVersion = process.version,
  run = (args, stdio) => execFileSync("npm", args, { encoding: "utf8", stdio }),
  log = console.log,
} = {}) {
  // Production staging must use the exact approved production endpoints.
  const staged = env.EAS_BUILD_PROFILE === "production-staged";
  if (staged) {
    if (!["ios", "android"].includes(env.EAS_BUILD_PLATFORM)) throw new Error("Invalid staged platform.");
    const required = {
      "EXPO_PUBLIC_API_BASE_URL": "https://api.desifaces.ai",
      "EXPO_PUBLIC_AUTH_BASE_URL": "https://api.desifaces.ai",
      "EXPO_PUBLIC_CORE_BASE_URL": "https://api.desifaces.ai/core",
      "EXPO_PUBLIC_FACE_BASE_URL": "https://api.desifaces.ai/face",
      "EXPO_PUBLIC_AUDIO_BASE_URL": "https://api.desifaces.ai/audio",
      "EXPO_PUBLIC_VIDEO_BASE_URL": "https://api.desifaces.ai/video",
      "EXPO_PUBLIC_FUSION_BASE_URL": "https://api.desifaces.ai/video",
      "EXPO_PUBLIC_DASHBOARD_BASE_URL": "https://api.desifaces.ai/dashboard",
      "EXPO_PUBLIC_PRICING_BASE_URL": "https://api.desifaces.ai/pricing",
      "EXPO_PUBLIC_DIRECTOR_BASE_URL": "https://api.desifaces.ai/director",
      "EXPO_PUBLIC_ASSISTANT_BASE_URL": "https://api.desifaces.ai/assistant",
      "EXPO_PUBLIC_FUSION_EXTENSION_BASE_URL": "https://api.desifaces.ai/fusion-extension",
      "EXPO_PUBLIC_BILLING_RETURN_URL_BASE": "https://web.desifaces.ai/app/billing",
      "EXPO_PUBLIC_DF_ENV": "production",
      "EXPO_NO_DOTENV": "1",
      "DF_TESTFLIGHT_INTERNAL": "0",
      "DF_NATIVE_VARIANT": "production"
    };
    for (const [key, value] of Object.entries(required)) {
      if (env[key] !== value) throw new Error("Invalid staged production setting: " + key);
    }
  }
  // All other build profiles, including original production, remain no-ops.
  const catalogDev = env.EAS_BUILD_PROFILE === "development-android-catalog-apk";
  const certDev = env.EAS_BUILD_PROFILE === "development-android-payment-certification-apk";
  const androidDev = env.EAS_BUILD_PROFILE === "development-play-internal" || catalogDev || certDev;
  if (certDev) {
    if (env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY !== "0" || env.EXPO_PUBLIC_DF_ANDROID_PAYMENT_CERTIFICATION !== "1") throw new Error("Invalid DEV payment certification setting.");
    const base = require("../eas.json").build["development-play-internal"].env;
    for (const [key, value] of Object.entries(base)) {
      if (env[key] !== value) throw new Error("Invalid DEV payment certification build setting: " + key);
    }
  }
  if (catalogDev) {
    if (env.EXPO_PUBLIC_DF_ANDROID_CATALOG_ONLY !== "1") throw new Error("Catalog-only safety setting is missing.");
    const base = require("../eas.json").build["development-play-internal"].env;
    for (const [key, value] of Object.entries(base)) {
      if (env[key] !== value) throw new Error("Invalid DEV catalog build setting: " + key);
    }
  }
  if (!staged && !androidDev && env.EAS_BUILD_PROFILE !== "development-testflight") return;
  if (!staged && (env.EAS_BUILD_PLATFORM !== (androidDev ? "android" : "ios") ||
      (androidDev && (env.DF_NATIVE_VARIANT !== "production" || env.EXPO_NO_DOTENV !== "1")) || env.EXPO_PUBLIC_DF_ENV !== "development" ||
      env.DF_TESTFLIGHT_INTERNAL !== "1")) {
    throw new Error("Refusing to modify the toolchain outside the DEV store testing build.");
  }
  if (nodeVersion !== NODE) throw new Error("Unexpected TestFlight Node version: " + nodeVersion);
  const version = () => String(run(["--version"], ["ignore", "pipe", "inherit"])).trim();
  let actual = version();
  if (actual !== NPM) {
    log("TESTFLIGHT_NPM_BOOTSTRAP=" + actual + " -> " + NPM);
    // EAS's disposable build runner only. Do not install/change app dependencies.
    run(["install", "--global", "npm@" + NPM, "--ignore-scripts", "--no-audit", "--no-fund"], "inherit");
    actual = version();
  }
  if (actual !== NPM) throw new Error("Unexpected TestFlight npm version: " + actual);
  log("TESTFLIGHT_NODE=" + nodeVersion);
  log("TESTFLIGHT_NPM=" + actual);
  log("TESTFLIGHT_TOOLCHAIN=PASS");
}

module.exports = { ensureToolchain };
if (require.main === module) ensureToolchain();
