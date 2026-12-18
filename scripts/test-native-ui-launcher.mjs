import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertMetroRoot, assertLocalManifest, devClientUrl, simulatorId } from "./launch-native-ui-simulator.mjs";

test("dev-client URL targets only the exact localhost port and DEV app scheme", () => {
  const url = new URL(devClientUrl(18279));
  assert.equal(url.protocol, "desifaces-dev:");
  assert.equal(url.hostname, "expo-development-client");
  assert.equal(url.searchParams.get("url"), "http://127.0.0.1:18279");
  assert.throws(() => devClientUrl(0));
});
test("Metro root check fails closed when a stale checkout responds", () => {
  const a = mkdtempSync(join(tmpdir(), "desifaces UI "));
  const b = mkdtempSync(join(tmpdir(), "desifaces old "));
  try {
    assert.doesNotThrow(() => assertMetroRoot(encodeURI(a), a));
    assert.throws(() => assertMetroRoot(encodeURI(b), a), /mismatch/);
    assert.throws(() => assertMetroRoot(null, a), /mismatch/);
  } finally { rmSync(a, {recursive:true}); rmSync(b, {recursive:true}); }
});
test("only a booted available simulator can be selected", () => {
  const devices = { devices: { ios: [
    {udid:"one", state:"Booted", isAvailable:true},
    {udid:"two", state:"Shutdown", isAvailable:true},
  ] }};
  assert.equal(simulatorId(devices), "one");
  assert.equal(simulatorId(devices, "one"), "one");
  assert.throws(() => simulatorId(devices, "two"));
  devices.devices.ios[1].state = "Booted";
  assert.throws(() => simulatorId(devices));
  assert.equal(simulatorId(devices, "two"), "two");
});

test("iOS manifest must target the verified Metro server, not a stale server", () => {
  const base = "http://127.0.0.1:18279";
  const manifest = {launchAsset:{url:base+"/node_modules/expo-router/entry.bundle?platform=ios"}};
  assert.doesNotThrow(() => assertLocalManifest(manifest, base));
  assert.throws(() => assertLocalManifest(manifest, "http://127.0.0.1:8081"), /verified Metro/);
  assert.throws(() => assertLocalManifest({launchAsset:{url:base+"/entry.bundle?platform=android"}}, base), /verified Metro/);
});
