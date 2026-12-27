import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContentReport, isContentReportValid } from "../src/core/api/contentReport.ts";
const valid = { name: " Test User ", email: " test@example.test ", description: " Concern about this image. " };
test("report matches existing authenticated support schema", () => {
  const report = buildContentReport({...valid, studio: "video", contentReference: "asset_123"});
  assert.equal(report.topic, "general"); assert.equal(report.product_area, "fusion");
  assert.equal(report.priority, "high"); assert.equal(report.subject, "Offensive content report");
  assert.equal(report.email, "test@example.test"); assert.equal(report.context.content_reference, "asset_123");
  assert.deepEqual(report.attachment_urls, []);
});
test("general report without an asset is supported", () => {
  const report = buildContentReport(valid);
  assert.equal(report.product_area, "other"); assert.equal("content_reference" in report.context, false);
});
test("URLs and malformed references do not enter report context", () => {
  for (const ref of ["https://example.test/private?sig=secret", "x".repeat(161), "../other"]) {
    assert.equal("content_reference" in buildContentReport({...valid, contentReference: ref}).context, false);
  }
});
test("invalid descriptions and identity are rejected", () => {
  for (const input of [{...valid, description:"short"}, {...valid, description:"x".repeat(2001)}, {...valid, email:"wrong"}, {...valid, name:"a"}]) {
    assert.equal(isContentReportValid(input), false);
    assert.throws(() => buildContentReport(input));
  }
});
test("all studio categories map to supported backend product areas", () => {
  for (const [studio, area] of [["face","face"],["audio","audio"],["fusion","fusion"],["video","fusion"],["unknown","other"]]) {
    assert.equal(buildContentReport({...valid,studio}).product_area, area);
  }
});
