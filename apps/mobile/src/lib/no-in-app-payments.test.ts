import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { scanText } from "../../scripts/check-no-payments.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const mobileRoot = join(here, "..", "..");
const src = (p: string) => readFileSync(join(mobileRoot, "src", p), "utf8");

test("the scanner flags purchase UI strings and payment endpoints", () => {
  const bad = [
    "Buy credits",
    "Pay now",
    ">Subscribe<",
    "Donate",
    "Continue to payment",
    "/fees/fapshi/collect/",
    "/ai/credits/purchase/",
    "Support our Vision",
  ];
  for (const text of bad) {
    assert.ok(scanText(text, "x.tsx").length > 0, `should flag: ${text}`);
  }
});

test("the scanner leaves ordinary code and neutral messages alone", () => {
  const ok = [
    "obs.subscribe(handler)",
    "This feature is not available right now. Please contact your school administrator.",
    "unsubscribed",
  ];
  for (const text of ok) {
    assert.deepEqual(scanText(text, "x.tsx"), [], `should not flag: ${text}`);
  }
});

test("the mobile source contains no purchase UI and no payment-initiation endpoint", () => {
  const result = spawnSync(process.execPath, [join(mobileRoot, "scripts", "check-no-payments.mjs")], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("no API service defines a payment-initiation function", () => {
  const forbidden: [string, RegExp][] = [
    ["lib/api/services/fees.service.ts", /fapshiCollect|fapshiStatus/],
    ["lib/api/services/ai-credits.service.ts", /startPurchase|getPurchase|getQuote/],
    ["lib/api/services/support.service.ts", /collectSupport|supportPaymentStatus|createSupport/],
    ["lib/api/services/registry.ts", /buyApp|paymentStatus/],
    ["lib/api/services/schools.service.ts", /paySchoolSubscription/],
    ["lib/api/endpoints.ts", /FAPSHI|PURCHASE|PRICING|COLLECT/],
  ];
  for (const [file, re] of forbidden) {
    assert.doesNotMatch(src(file), re, `${file} must not contain ${re}`);
  }
});

test("purchase-only screens are not part of the app", () => {
  for (const gone of [
    "components/ai-credits/buy-credits.tsx",
    "app/dashboard/support-us/page.tsx",
    "app/dashboard/ai-economics/page.tsx",
    "app/dashboard/fees/subscription.tsx",
    "components/dashboard/school-platform-bill-card.tsx",
    "components/dashboard/platform-billing-panel.tsx",
  ]) {
    assert.equal(existsSync(join(mobileRoot, "src", gone)), false, `${gone} must not exist`);
  }
});

test("the recording of staff-received payments never reaches the gateway", () => {
  const record = src("app/dashboard/fees/record-payment.tsx");
  assert.match(record, /feesService\.createPayment/);
  assert.doesNotMatch(record, /fapshi|collect/i);
});

test("tuition screens offer Pay through the fee button, with no payment form", () => {
  for (const file of ["app/dashboard/fees/page.tsx", "components/higher/my-fees-view.tsx"]) {
    const text = src(file);
    assert.match(text, /FeePayButton/);
    assert.doesNotMatch(text, /mobile money|MoMo|<Input|fapshi/i);
  }
});

test("the fee Pay button asks the backend for a pay link and opens it only in the system browser", () => {
  const btn = src("components/payments/fee-pay-button.tsx");
  assert.match(btn, /feesService\.createPayLink/);
  assert.match(btn, /amount_due/);
  assert.match(btn, /openFeePaymentLink/);
  assert.doesNotMatch(btn, /window\.open|iframe|InAppBrowser|fapshi/i);
  const svc = src("lib/api/services/fees.service.ts");
  assert.match(svc, /\/fees\/pay-links\//);
  assert.match(svc, /student_id/);
});

test("digital-item screens never render the fee Pay button or any link-out", () => {
  for (const file of [
    "app/dashboard/ai-credits/page.tsx",
    "components/ai-credits/credit-summary.tsx",
    "components/ai-credits/credit-prompts.tsx",
    "app/dashboard/subscription/page.tsx",
    "app/dashboard/app-market/page.tsx",
    "app/dashboard/layout.tsx",
    "app/dashboard/support/page.tsx",
    "app/dashboard/workspace/page.tsx",
  ]) {
    const text = src(file);
    assert.doesNotMatch(text, /FeePayButton|openFeePaymentLink|openPaymentLink|openExternalBrowser|createPayLink/, file);
  }
});

test("the subscription page is read-only", () => {
  const text = src("app/dashboard/subscription/page.tsx");
  assert.doesNotMatch(text, /<Input|createPayment|XAF|onClick=\{\(\) => void handlePay/);
});
