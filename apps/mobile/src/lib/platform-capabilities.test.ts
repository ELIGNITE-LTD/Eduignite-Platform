import assert from "node:assert/strict";
import { test } from "node:test";

import {
  InAppPaymentsDisabledError,
  assertInAppPaymentsEnabled,
  EXTERNAL_FEE_LINKS,
  EXTERNAL_PAYMENT_LINKS,
  externalFeeLinksEnabled,
  isFeePayUrl,
  openFeePaymentLink,
  computeInAppPaymentsEnabled,
  externalPaymentLinksEnabled,
  openPaymentLink,
  inAppPaymentsEnabled,
  isAllowedExternalUrl,
  isBlockedPaymentRoute,
  openExternalBrowser,
} from "./platform-capabilities";

const FLAG = "NEXT_PUBLIC_IN_APP_PAYMENTS";

function withFlag(value: string | undefined, fn: () => void) {
  const before = process.env[FLAG];
  if (value === undefined) delete process.env[FLAG];
  else process.env[FLAG] = value;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env[FLAG];
    else process.env[FLAG] = before;
  }
}

test("payments are disabled by default (flag unset)", () => {
  withFlag(undefined, () => assert.equal(inAppPaymentsEnabled(), false));
});

test("payments stay disabled for any flag value other than exactly 1", () => {
  for (const v of ["0", "", "true", "yes", "2"]) {
    withFlag(v, () => assert.equal(inAppPaymentsEnabled(), false, `flag=${v}`));
  }
});

test("pure decision: native shell always disables payments, even with the flag on", () => {
  assert.equal(computeInAppPaymentsEnabled({ flag: "1", native: true }), false);
  assert.equal(computeInAppPaymentsEnabled({ flag: "0", native: true }), false);
  assert.equal(computeInAppPaymentsEnabled({ flag: undefined, native: true }), false);
  assert.equal(computeInAppPaymentsEnabled({ flag: undefined, native: false }), false);
  assert.equal(computeInAppPaymentsEnabled({ flag: "1", native: false }), true);
});

test("assertInAppPaymentsEnabled refuses to run while disabled", () => {
  withFlag(undefined, () => {
    assert.throws(() => assertInAppPaymentsEnabled(), InAppPaymentsDisabledError);
  });
});

test("purchase-only routes are blocked while payments are disabled, other routes are not", () => {
  withFlag(undefined, () => {
    assert.equal(isBlockedPaymentRoute("/dashboard/support-us"), true);
    assert.equal(isBlockedPaymentRoute("/dashboard/support-us/"), true);
    assert.equal(isBlockedPaymentRoute("/dashboard/ai-economics"), true);
    assert.equal(isBlockedPaymentRoute("/dashboard/ai-credits/buy"), true);
    assert.equal(isBlockedPaymentRoute("/dashboard/ai-credits"), false);
    assert.equal(isBlockedPaymentRoute("/dashboard/fees"), false);
    assert.equal(isBlockedPaymentRoute(null), false);
  });
});

test("external URLs are limited to https eduignite.online", () => {
  assert.equal(isAllowedExternalUrl("https://eduignite.online/dashboard/fees"), true);
  assert.equal(isAllowedExternalUrl("https://www.eduignite.online/x"), true);
  assert.equal(isAllowedExternalUrl("http://eduignite.online/dashboard/fees"), false);
  assert.equal(isAllowedExternalUrl("https://eduignite.online.evil.com/"), false);
  assert.equal(isAllowedExternalUrl("https://evil.com/?u=eduignite.online"), false);
  assert.equal(isAllowedExternalUrl("javascript:alert(1)"), false);
  assert.equal(isAllowedExternalUrl("not a url"), false);
});

test("openExternalBrowser rejects a URL outside the allow-list", async () => {
  await assert.rejects(() => openExternalBrowser("https://evil.example.com/pay"), /Blocked external URL/);
});

test("digital-item payment links are OFF by default and the link-out path refuses to run", async () => {
  assert.equal(EXTERNAL_PAYMENT_LINKS, false);
  assert.equal(externalPaymentLinksEnabled(), false);
  await assert.rejects(() => openPaymentLink("https://eduignite.online/pay/abc"), InAppPaymentsDisabledError);
});

test("school-fee links are ON by default (fees only)", () => {
  assert.equal(EXTERNAL_FEE_LINKS, true);
  assert.equal(externalFeeLinksEnabled(), true);
});

test("only a backend-issued https://eduignite.online/pay/<token> URL counts as a fee pay link", () => {
  assert.equal(isFeePayUrl("https://eduignite.online/pay/abc123"), true);
  assert.equal(isFeePayUrl("https://eduignite.online/dashboard/subscription"), false);
  assert.equal(isFeePayUrl("http://eduignite.online/pay/abc"), false);
  assert.equal(isFeePayUrl("https://evil.com/pay/abc"), false);
  assert.equal(isFeePayUrl(undefined), false);
});

test("openFeePaymentLink refuses non-pay URLs before touching the browser", async () => {
  await assert.rejects(() => openFeePaymentLink("https://eduignite.online/ai-credits"), /Blocked external URL/);
  await assert.rejects(() => openFeePaymentLink("https://evil.com/pay/x"), /Blocked external URL/);
});
