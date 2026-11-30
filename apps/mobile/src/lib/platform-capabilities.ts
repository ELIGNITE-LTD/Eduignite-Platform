import { Capacitor } from "@capacitor/core";

/**
 * Single source of truth for what this build may do about money.
 *
 * Google Play's Payments policy forbids taking or steering payment for digital
 * goods and services (AI credits, platform subscriptions, donations, paid
 * apps, ...) outside Play Billing. EduIgnite settles all payments in the
 * browser, so the Android app must contain no purchase experience at all:
 * no buy/upgrade/renew/donate actions, no prices, no payment instructions and
 * no link telling people to pay elsewhere. Every screen asks this module
 * instead of scattering its own checks.
 *
 * The one exception is school tuition and fees (a real-world service), which
 * may point to the website through `openExternalBrowser` (see FEES_WEBSITE_URL).
 */

/** Where parents/students pay school fees: allowed for real-world services. */
export const FEES_WEBSITE_URL = "https://eduignite.online/dashboard/fees";
export const HIGHER_FEES_WEBSITE_URL = "https://eduignite.online/dashboard/higher/my-fees";

export interface CapabilityInputs {
  /** Value of NEXT_PUBLIC_IN_APP_PAYMENTS at build time. */
  flag?: string | undefined;
  /** True when running inside the Capacitor native shell. */
  native: boolean;
}

/** Pure decision, exported for tests. Disabled unless explicitly enabled AND not native. */
export function computeInAppPaymentsEnabled({ flag, native }: CapabilityInputs): boolean {
  if (native) return false;
  return flag === "1";
}

export function isNativeShell(): boolean {
  try {
    return Capacitor?.isNativePlatform?.() ?? false;
  } catch {
    return false;
  }
}

/**
 * False in the Android app, and false in any build of this package unless
 * NEXT_PUBLIC_IN_APP_PAYMENTS=1 is set explicitly (it is never set for Android).
 */
export function inAppPaymentsEnabled(): boolean {
  return computeInAppPaymentsEnabled({
    flag: process.env.NEXT_PUBLIC_IN_APP_PAYMENTS,
    native: isNativeShell(),
  });
}

/** Thrown by payment-initiation code reached while payments are disabled. */
export class InAppPaymentsDisabledError extends Error {
  constructor() {
    super("In-app payments are not available in this app.");
    this.name = "InAppPaymentsDisabledError";
  }
}

/** Call at the top of any function that would start a payment. */
export function assertInAppPaymentsEnabled(): void {
  if (!inAppPaymentsEnabled()) throw new InAppPaymentsDisabledError();
}

/** Only https URLs on eduignite.online (or its sub-domains) may be opened. */
export function isAllowedExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "eduignite.online" || u.hostname.endsWith(".eduignite.online"));
  } catch {
    return false;
  }
}

/**
 * Open a URL in the device's system browser (never inside the app's WebView).
 * Only for real-world services such as school fees; never for digital goods.
 */
export async function openExternalBrowser(url: string): Promise<void> {
  if (!isAllowedExternalUrl(url)) throw new Error("Blocked external URL");
  if (isNativeShell()) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Routes that exist only to buy or configure the price of something. They are
 * not built into this app; the guard keeps a deep link or an old bookmark from
 * ever rendering a payment screen should one be re-added by mistake.
 */
export const PAYMENT_ONLY_ROUTES = [
  "/dashboard/support-us",
  "/dashboard/ai-economics",
  "/dashboard/ai-credits/buy",
] as const;

/** True when `pathname` is a purchase-only screen that must not render while in-app payments are off. */
export function isBlockedPaymentRoute(pathname: string | null | undefined): boolean {
  if (inAppPaymentsEnabled()) return false;
  const path = (pathname || "").replace(/\/+$/, "");
  return PAYMENT_ONLY_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}
