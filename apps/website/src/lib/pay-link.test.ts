import assert from "node:assert/strict";
import { test } from "node:test";

import {
  checkAmount,
  detectOperator,
  formatXaf,
  normalizeCameroonPhone,
  pickLanguage,
  shareMessage,
  tokenFromUrl,
  whatsappShareUrl,
} from "./pay-link";

test("formatXaf groups thousands per language", () => {
  assert.equal(formatXaf(32000, "en"), "32,000 XAF");
  assert.equal(formatXaf(32000, "fr"), "32 000 XAF");
  assert.equal(formatXaf("1500.4"), "1,500 XAF");
  assert.equal(formatXaf(null), "0 XAF");
});

test("pickLanguage follows the browser, then the school hint", () => {
  assert.equal(pickLanguage("fr-CM"), "fr");
  assert.equal(pickLanguage("en-US"), "en");
  assert.equal(pickLanguage("de", "en"), "en");
  assert.equal(pickLanguage("", null), "fr");
});

test("normalizeCameroonPhone accepts local and international forms", () => {
  for (const ok of ["677123456", "677 12 34 56", "+237677123456", "00237 677-12-34-56", "237677123456"]) {
    assert.equal(normalizeCameroonPhone(ok), "677123456", ok);
  }
  for (const bad of ["", "12345", "0677123456", "+33612345678", "67712345a", "577123456"]) {
    assert.equal(normalizeCameroonPhone(bad), null, bad);
  }
});

test("detectOperator hints MTN and Orange", () => {
  assert.equal(detectOperator("677123456"), "mtn");
  assert.equal(detectOperator("651123456"), "mtn");
  assert.equal(detectOperator("690123456"), "orange");
  assert.equal(detectOperator("656123456"), "orange");
  assert.equal(detectOperator("nonsense"), null);
});

test("checkAmount enforces minimum, due and whole francs", () => {
  assert.deepEqual(checkAmount("5 000", 32000), { ok: true, amount: 5000 });
  assert.deepEqual(checkAmount("", 32000), { ok: false, reason: "empty" });
  assert.deepEqual(checkAmount("12.5", 32000), { ok: false, reason: "invalid" });
  assert.deepEqual(checkAmount("-5", 32000), { ok: false, reason: "invalid" });
  assert.deepEqual(checkAmount("499", 32000), { ok: false, reason: "too_small", limit: 500 });
  assert.deepEqual(checkAmount("32001", 32000), { ok: false, reason: "too_large", limit: 32000 });
  // the last small balance can always be cleared
  assert.deepEqual(checkAmount("200", 200), { ok: true, amount: 200 });
});

test("share message is bilingual and carries the link", () => {
  const url = "https://eduignite.online/pay/abc";
  const msg = shareMessage("Amina", url);
  assert.ok(msg.includes("Pay school fees") && msg.includes("Payez les frais"));
  assert.equal((msg.match(/pay\/abc/g) || []).length, 2);
  assert.ok(whatsappShareUrl("Amina", url).startsWith("https://wa.me/?text=Pay%20school"));
});

test("tokenFromUrl", () => {
  assert.equal(tokenFromUrl("https://eduignite.online/pay/Ab-_9/"), "Ab-_9");
  assert.equal(tokenFromUrl("https://x.test/other"), "");
});
