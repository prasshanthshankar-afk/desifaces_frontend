const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { promisify } = require("node:util");

async function main() {
  const lock = require("../package-lock.json").packages;
  assert.equal(lock["node_modules/expo"].version, "55.0.31");
  assert.equal(lock["node_modules/react-native"].version, "0.83.10");
  assert.equal(lock["node_modules/glob-secure"].name, "glob");
  assert.equal(lock["node_modules/glob-secure"].version, "15.0.8");
  assert.equal(lock["node_modules/decode-uri-component-secure"].name, "decode-uri-component");
  assert.equal(lock["node_modules/decode-uri-component-secure"].version, "0.5.1");
  for (const [location, entry] of Object.entries(lock)) {
    if (!location.includes("node_modules/") || !entry.version || entry.link) continue;
    const name = entry.name || location.split("node_modules/").pop();
    if (name === "glob") assert.equal(entry.version, "15.0.8");
    if (name === "decode-uri-component") assert.equal(entry.version, "0.5.1");
  }

  const query = require("query-string");
  for (const [key, value] of Object.entries({
    storyId: "s1", workflowId: "w1", locale: "hi-IN", name: "தமிழ் भाषा + & =",
  })) assert.equal(query.parse(query.stringify({ [key]: value }))[key], value);
  assert.equal(query.parse("hello=a%ZZ").hello, "a%ZZ");
  assert.equal(query.parse("x=a+b").x, "a b");
  assert.deepEqual(query.parse("a=1&a=2").a, ["1", "2"]);

  const css = require("css-select");
  const root = { type: "tag", name: "g", attribs: { class: "tile" }, children: [] };
  assert.ok(css.is(root, "g.tile"));
  assert.ok(!css.is(root, "g.other"));

  const size = require("image-size");
  const imageSize = size.default || size;
  assert.ok(imageSize(fs.readFileSync(path.join(__dirname, "../assets/piku-avatar.jpg"))).width);
  const { z } = require("zod");
  assert.equal(z.object({ name: z.string() }).parse({ name: "test" }).name, "test");
  require("@expo/cli/build/src/start/server/DevToolsPlugin.schema.js");
  require("@expo/cli/build/src/start/server/createMCPDevToolsExtensionSchema.js");
  assert.equal(typeof require("xcode").project, "function");
  assert.equal(require("cross-spawn").sync(process.execPath, ["-e", "process.stdout.write('pass')"], { encoding: "utf8" }).stdout, "pass");

  const base = fs.mkdtempSync(path.join(os.tmpdir(), "df-glob-compat-"));
  try {
    fs.mkdirSync(path.join(base, "src"));
    for (const name of ["A.ts", "B.ts", "C.js"]) fs.writeFileSync(path.join(base, "src", name), "");
    const glob = require("glob");
    assert.deepEqual(glob.sync("**/*.ts", { cwd: base, ignore: "**/B.ts" }), ["src/A.ts"]);
    assert.deepEqual(await promisify(glob)("**/*.ts", { cwd: base, ignore: "**/B.ts" }), ["src/A.ts"]);
    assert.ok(glob.hasMagic("**/*.ts"));
    for (const consumer of [
      "@react-native/codegen/package.json", "react-native/package.json", "rimraf/package.json",
      "test-exclude/package.json", "babel-plugin-module-resolver/package.json", "@expo/cli/package.json",
    ]) {
      const resolved = createRequire(require.resolve(consumer))("glob");
      assert.equal(typeof resolved, "function", consumer);
      assert.equal(resolved.sync("**/*.ts", { cwd: base }).length, 2, consumer);
    }
    await promisify(require("rimraf"))(path.join(base, "src", "*.ts"));
    assert.ok(!fs.existsSync(path.join(base, "src", "A.ts")));
    assert.ok(fs.existsSync(path.join(base, "src", "C.js")));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
  console.log("SECURITY_DEPENDENCY_COMPATIBILITY=PASS");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
