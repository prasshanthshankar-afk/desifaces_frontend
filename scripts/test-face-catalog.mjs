import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activeFaceCatalogSelection, availableFaceCatalog, fetchFreshFaceCatalog,
  requireMatchingFaceCatalog, validateFaceCatalog,
} from "../src/features/face/api/faceCatalogPolicy.ts";

const row = (code, is_active = true) => ({ code, label: code, is_active });
const catalog = (revision = 5) => ({
  domain: "face", revision, lang: "en",
  regions: [row("usa")],
  contexts: [row("generic"), row("removed", false)],
  use_cases: [row("profile")],
});
const json = (data) => new Response(JSON.stringify(data), { status: 200, headers: {"content-type":"application/json"} });
const params = { base: "https://example.invalid/core", token: "mock-only", lang: "en" };

test("valid authoritative catalog excludes inactive templates", () => {
  const data = validateFaceCatalog(catalog(), "en");
  assert.deepEqual(data.contexts.map(r => r.code), ["generic"]);
  assert.equal(activeFaceCatalogSelection(data, "removed", "profile"), false);
  assert.equal(activeFaceCatalogSelection(data, "generic", "profile"), true);
});
test("empty authoritative lists are valid but old selected templates are not", () => {
  const data = validateFaceCatalog({...catalog(), contexts: [], use_cases: []}, "en");
  assert.equal(activeFaceCatalogSelection(data, null, null), true);
  assert.equal(activeFaceCatalogSelection(data, "generic", null), false);
});
for (const [name, make] of [
  ["incorrect domain", () => ({...catalog(), domain: "audio"})],
  ["incorrect language", () => ({...catalog(), lang: "hi"})],
  ["missing revision", () => ({...catalog(), revision: undefined})],
  ["negative revision", () => catalog(-1)],
  ["fractional revision", () => catalog(1.5)],
  ["missing list", () => ({...catalog(), use_cases: undefined})],
  ["nonboolean activation", () => ({...catalog(), contexts: [{...row("x"), is_active: "true"}]})],
  ["missing label", () => ({...catalog(), contexts: [{...row("x"), label: ""}]})],
  ["duplicate code including inactive", () => ({...catalog(), contexts: [row("x"), row("x", false)]})],
  ["invalid sort order", () => ({...catalog(), use_cases: [{...row("x"), sort_order: "1"}]})],
]) {
  test("rejects " + name, () => assert.throws(() => validateFaceCatalog(make(), "en"), /invalid/));
}
test("allows nullable optional metadata from backend", () => {
  const data = validateFaceCatalog({...catalog(), contexts: [{...row("x"), glamour_level: null}]}, "en");
  assert.equal(data.contexts[0].glamour_level, null);
});
test("fetch attaches current auth, cache bypass, no ETag, canonical route", async () => {
  const data = await fetchFreshFaceCatalog({...params, fetcher: async (url, init) => {
    assert.equal(url, "https://example.invalid/core/api/masterdata/face?lang=en");
    assert.equal(init.method, "GET");
    assert.equal(init.cache, "no-store");
    assert.equal(init.headers.Authorization, "Bearer mock-only");
    assert.equal(init.headers["Cache-Control"], "no-cache, no-store");
    assert.equal(init.headers["If-None-Match"], undefined);
    return json(catalog());
  }});
  assert.equal(data.revision, 5);
});
test("root URL uses canonical routed path", async () => {
  await fetchFreshFaceCatalog({...params, base: "https://example.invalid", fetcher: async url => {
    assert.equal(url, "https://example.invalid/core/api/masterdata/face?lang=en");
    return json(catalog());
  }});
});
test("route fallback only for 404", async () => {
  const calls = [];
  const data = await fetchFreshFaceCatalog({...params, fetcher: async url => {
    calls.push(url);
    return calls.length === 1 ? new Response(null,{status:404}) : json(catalog());
  }});
  assert.equal(calls.length, 2); assert.equal(data.revision, 5);
});
for (const status of [304,401,403,429,500,503]) {
  test("fails closed for HTTP " + status + " without alternate path", async () => {
    let calls = 0;
    await assert.rejects(fetchFreshFaceCatalog({...params, fetcher: async () => {
      calls++; return new Response(null,{status});
    }}));
    assert.equal(calls,1);
  });
}
test("all missing routes fails without stale fallback", async () => {
  let calls = 0;
  await assert.rejects(fetchFreshFaceCatalog({...params, fetcher: async () => {
    calls++; return new Response(null,{status:404});
  }}), /unavailable/);
  assert.equal(calls,3);
});
test("network failure after a prior good load never returns old catalog", async () => {
  await fetchFreshFaceCatalog({...params, fetcher: async () => json(catalog())});
  let calls = 0;
  await assert.rejects(fetchFreshFaceCatalog({...params, fetcher: async () => {
    calls++; throw new Error("offline");
  }}), /refresh/);
  assert.equal(calls,1);
});
test("malformed 200 fails closed and does not try other paths", async () => {
  let calls = 0;
  await assert.rejects(fetchFreshFaceCatalog({...params, fetcher: async () => {
    calls++; return new Response("<html>error</html>",{status:200});
  }}), /invalid/);
  assert.equal(calls,1);
});
test("no auth makes no request", async () => {
  await assert.rejects(fetchFreshFaceCatalog({...params, token:"", fetcher: async () => {
    assert.fail("must not fetch");
  }}), /Sign in/);
});
test("a second request reads changed data instead of stale entries", async () => {
  const first = await fetchFreshFaceCatalog({...params, fetcher: async () => json(catalog(5))});
  const second = await fetchFreshFaceCatalog({...params, fetcher: async () => json({...catalog(6), contexts: []})});
  assert.equal(activeFaceCatalogSelection(first,"generic","profile"),true);
  assert.equal(activeFaceCatalogSelection(second,"generic","profile"),false);
  assert.throws(() => requireMatchingFaceCatalog(first, second, "generic", "profile"), /changed/);
});
test("generation and quote rechecks reject a changed revision even when selected codes stay active", () => {
  assert.throws(() => requireMatchingFaceCatalog(validateFaceCatalog(catalog(5),"en"), validateFaceCatalog(catalog(6),"en"),"generic","profile"), /changed/);
});
test("generation and quote rechecks accept matching fresh active catalog", () => {
  const data = validateFaceCatalog(catalog(),"en");
  assert.doesNotThrow(() => requireMatchingFaceCatalog(data,data,"generic","profile"));
  assert.throws(() => requireMatchingFaceCatalog(data,data,"removed","profile"),/changed/);
  assert.throws(() => requireMatchingFaceCatalog(data,undefined,null,null),/unavailable/);
});
test("retained query data is invisible while fetching, disabled, errored or not checked since mount", () => {
  const data = validateFaceCatalog(catalog(),"en");
  const ready = {enabled:true, fetchedAfterMount:true, succeeded:true, idle:true, data};
  assert.equal(availableFaceCatalog(ready),data);
  for (const gate of ["enabled","fetchedAfterMount","succeeded","idle"]) {
    assert.equal(availableFaceCatalog({...ready,[gate]:false}),undefined);
  }
});
test("screen uses auth-scoped fresh catalog and revalidates before both price and create", () => {
  const source = readFileSync(new URL("../src/features/face/FaceStudioScreen.tsx",import.meta.url),"utf8");
  const api = readFileSync(new URL("../src/features/face/api/masterdataFace.ts",import.meta.url),"utf8");
  assert.match(source,/queryKey: \["masterdata-face-v2", authSessionKey, "en"\]/);
  assert.match(source,/isFocused && catalogAppState === "active"/);
  assert.match(source,/networkMode: "always"/);
  assert.match(source,/await requireCurrentFaceCatalog\(\);\s*const created = await apiCreateFaceJob/);
  assert.match(source,/await requireCurrentFaceCatalog\(\);\s*const preview = await postFacePricingPreviewDirect/);
  assert.match(source,/JSON\.stringify\(\[authSessionKey, mdQ\.data\?\.revision/);
  assert.match(source,/open=\{openUseCase && !!md\}/);
  assert.match(source,/open=\{openContext && !!md\}/);
  assert.doesNotMatch(api,/AsyncStorage|If-None-Match|df_master_face_v1/);
});
