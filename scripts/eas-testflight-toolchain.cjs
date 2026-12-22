const { execFileSync } = require("node:child_process");

const NODE = "v24.24.0";
const NPM = "11.21.3";

function ensureToolchain({
  env = process.env,
  nodeVersion = process.version,
  run = (args, stdio) => execFileSync("npm", args, { encoding: "utf8", stdio }),
  log = console.log,
} = {}) {
  // All other build profiles, including production, are deliberately no-ops.
  const androidDev = env.EAS_BUILD_PROFILE === "development-play-internal";
  if (!androidDev && env.EAS_BUILD_PROFILE !== "development-testflight") return;
  if (env.EAS_BUILD_PLATFORM !== (androidDev ? "android" : "ios") ||
      (androidDev && (env.DF_NATIVE_VARIANT !== "production" || env.EXPO_NO_DOTENV !== "1")) || env.EXPO_PUBLIC_DF_ENV !== "development" ||
      env.DF_TESTFLIGHT_INTERNAL !== "1") {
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
