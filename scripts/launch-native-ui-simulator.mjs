import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { realpathSync, readFileSync } from "node:fs";
import { platform } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const appId = "ai.desifaces.app.dev";

export function devClientUrl(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid Metro port");
  return "desifaces-dev://expo-development-client/?url=" + encodeURIComponent("http://127.0.0.1:" + port);
}

export function assertMetroRoot(header, expectedRoot) {
  if (!header || realpathSync(decodeURI(header)) !== realpathSync(expectedRoot)) {
    throw new Error("Metro project root mismatch: " + (header || "no project root"));
  }
}

export function assertLocalManifest(manifest, metroUrl) {
  const bundle = new URL(manifest.launchAsset?.url || manifest.bundleUrl || "invalid:");
  if (bundle.origin !== metroUrl || !bundle.pathname.endsWith(".bundle") ||
      bundle.searchParams.get("platform") !== "ios") {
    throw new Error("Manifest does not route iOS to the verified Metro server.");
  }
}

export function simulatorId(json, requested) {
  const booted = Object.values(json.devices).flat().filter(d => d.state === "Booted" && d.isAvailable);
  if (requested) {
    if (!booted.some(d => d.udid === requested)) throw new Error("Requested simulator is not booted and available.");
    return requested;
  }
  if (booted.length !== 1) throw new Error("Boot exactly one iOS simulator or pass its UDID.");
  return booted[0].udid;
}

async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  const port = server.address().port;
  await new Promise((ok, fail) => server.close(err => err ? fail(err) : ok()));
  return port;
}

async function launch() {
  if (platform() !== "darwin") throw new Error("This launcher requires macOS and a previously installed DEV iOS simulator app.");
  const expected = process.argv[2];
  if (!/^[a-f0-9]{40}$/.test(expected || "")) throw new Error("Usage: node scripts/launch-native-ui-simulator.mjs <expected Git SHA> [simulator UDID]");
  const git = args => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const revision = git(["rev-parse", "HEAD"]);
  if (revision !== expected) throw new Error("Unexpected Git revision: " + revision);
  if (git(["status", "--porcelain", "--untracked-files=no"])) throw new Error("Tracked files have local edits. Refusing a non-certified source tree.");

  const devices = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "booted", "-j"], { encoding: "utf8" }));
  const udid = simulatorId(devices, process.argv[3]);
  // Fail rather than using another installed app or reinstalling/clearing data.
  const appPath = execFileSync("xcrun", ["simctl", "get_app_container", udid, appId, "app"], { encoding: "utf8" }).trim();
  const schemeList = execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleURLTypes", appPath + "/Info.plist"], { encoding: "utf8" });
  if (!schemeList.split(/\s+/).includes("desifaces-dev")) throw new Error("Installed DEV app does not register desifaces-dev.");

  const profile = JSON.parse(readFileSync(resolve(root, "eas.json"), "utf8")).build.development;
  if (profile.env.EXPO_PUBLIC_DF_ENV !== "development" ||
      profile.env.EXPO_PUBLIC_API_BASE_URL !== "https://dev-api.desifaces.ai") throw new Error("Not a DEV profile.");
  const env = { ...process.env, ...profile.env, EXPO_NO_DOTENV: "1", DF_NATIVE_VARIANT: "development",
    EXPO_PUBLIC_DF_NATIVE_REVISION: revision, CI: "1" };
  const port = await freePort();
  const url = "http://127.0.0.1:" + port;
  console.log("MOBILE_SOURCE=" + root + "\nMOBILE_VERSION=" + revision + "\nMETRO_URL=" + url + "\nDEV_APP_ID=" + appId);

  // Invoke this worktree's Expo CLI, never a globally installed CLI or old Metro process.
  const child = spawn(process.execPath, ["--dns-result-order=ipv4first", resolve(root, "node_modules/expo/bin/cli"), "start", "--dev-client", "--clear",
    "--localhost", "--port", String(port), "--scheme", "desifaces-dev"], { cwd: root, env, stdio: "inherit" });
  let exited = false;
  const stopped = new Promise((ok, fail) => {
    child.once("error", error => { exited = true; fail(error); });
    child.once("exit", (code, signal) => { exited = true; ok({code, signal}); });
  });
  // Attach a rejection handler immediately; the promise is also awaited below.
  stopped.catch(() => {});
  const stop = () => { if (!exited) child.kill("SIGTERM"); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    let ready = false;
    for (let attempt = 0; attempt < 120 && !exited; attempt++) {
      let response;
      try { response = await fetch(url + "/status", { signal: AbortSignal.timeout(1500) }); }
      catch { await delay(500); continue; }
      // A reachable listener must be this exact checkout, never silently reused.
      assertMetroRoot(response.headers.get("x-react-native-project-root"), root);
      try {
        if (response.ok && (await response.text()) === "packager-status:running") { ready = true; break; }
      } catch { /* Metro may still be initializing after flushing headers. */ }
      await delay(500);
    }
    if (!ready || exited) throw new Error("Fresh Metro did not become ready.");
    console.log("METRO_PROJECT_ROOT_VERIFIED=PASS");
    const response = await fetch(url, {
      headers: { "expo-platform": "ios", "expo-protocol-version": "0", accept: "application/expo+json" },
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw new Error("Metro manifest returned HTTP " + response.status);
    assertLocalManifest(await response.json(), url);
    console.log("METRO_IOS_MANIFEST_VERIFIED=PASS");

    // Close only the development app, then explicitly route it to the verified server.
    // No simulator reset, app uninstall, credential or cache/data removal.
    spawnSync("xcrun", ["simctl", "terminate", udid, appId], { stdio: "ignore" });
    execFileSync("xcrun", ["simctl", "openurl", udid, devClientUrl(port)], { stdio: "inherit" });
    console.log("DEV_CLIENT_URL_OPENED=PASS");
    console.log("Wait for DF_NATIVE_UI_ACTIVE and DF_NATIVE_CAST_LAYOUT_ACTIVE in the Metro log.");
    console.log("Leave this process running while testing the simulator.");
    const outcome = await stopped;
    if (outcome.code) throw new Error("Metro exited with code " + outcome.code);
  } finally {
    stop();
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  launch().catch(error => { console.error(error.message); process.exitCode = 1; });
}
