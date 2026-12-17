import assert from "node:assert/strict";
import test from "node:test";
import {
  colorProblem,
  defaultDocumentStyle,
  getDocumentStyle,
  isFailingMark,
  isReservedRed,
  normalizeDocumentStyle,
  setDocumentStyles,
} from "./document-styles";

test("failing marks: strictly below the pass mark, blanks never fail", () => {
  assert.equal(isFailingMark(9.99), true);
  assert.equal(isFailingMark(10), false);
  assert.equal(isFailingMark("0"), true);
  assert.equal(isFailingMark(0), true);
  assert.equal(isFailingMark(""), false);
  assert.equal(isFailingMark(null), false);
  assert.equal(isFailingMark(undefined), false);
});

test("reserved red matches the server rule", () => {
  assert.equal(isReservedRed("#ff0000"), true);
  assert.equal(isReservedRed("#b91c1c"), true);
  assert.equal(isReservedRed("#173a5b"), false);
  assert.equal(isReservedRed("#fde8e8"), false); // pastel
  assert.equal(isReservedRed("#5a1010"), false); // very dark
});

test("colour validation: hex, readability and red only on academic documents", () => {
  assert.match(colorProblem("report_card", "primary", "blue") ?? "", /hex/);
  assert.match(colorProblem("report_card", "primary", "#ffffff") ?? "", /light/);
  assert.match(colorProblem("report_card", "accent", "#dd1111") ?? "", /reserved/);
  assert.equal(colorProblem("fee_receipt", "accent", "#dd1111"), null);
  assert.equal(colorProblem("report_card", "secondary", "#e0f2fe"), null);
});

test("unknown templates and bad colours fall back to the defaults", () => {
  const style = normalizeDocumentStyle("report_card", { template: "nope", colors: { primary: "red", accent: "#123456" } });
  assert.equal(style.template, "classic");
  assert.equal(style.colors.primary, defaultDocumentStyle("report_card").colors.primary);
  assert.equal(style.colors.accent, "#123456");
});

test("an explicit style wins over the school store, which wins over defaults", () => {
  setDocumentStyles({ transcript: { template: "modern", colors: {}, customized: true } }, "school-a");
  assert.equal(getDocumentStyle("transcript").template, "modern");
  assert.equal(getDocumentStyle("transcript", { template: "minimal" }).template, "minimal");
  assert.equal(getDocumentStyle("certificate").template, "classic");
});
