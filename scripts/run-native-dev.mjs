import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { platform } from "node:os";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = process.argv[2] || "ios";
if (!["ios", "android", "start"].includes(target)) {
  console.error("Usage: node scripts/run-native-dev.mjs ios|android|start");
  process.exit(2);
}
if (target === "ios" && platform() !== "darwin") {
  console.error("iOS device installation requires macOS and Xcode.");
  process.exit(2);
}
const profile = JSON.parse(readFileSync(new URL("../eas.json", import.meta.url), "utf8")).build.development;
const env = { ...process.env, ...profile.env, EXPO_NO_DOTENV: "1", DF_NATIVE_VARIANT: "development" };
const args = target === "start" ? ["expo", "start", "--dev-client", "--clear"] : ["expo", "run:" + target, "--device"];
const result = spawnSync("npx", args, { cwd: root, env, stdio: "inherit" });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
