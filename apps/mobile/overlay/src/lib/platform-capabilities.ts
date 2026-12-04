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
 * may open a backend-issued pay link in the system browser (`externalFeeLinksEnabled()`).
 */

/**
 * Two switches for sending people from the app to a payment page on the website.
 *
 * - externalFeeLinksEnabled(): SCHOOL FEES ONLY (a real-world service, which
 *   Google Play allows to be paid outside Play Billing). On in the Android
 *   build; set NEXT_PUBLIC_EXTERNAL_FEE_LINKS=0 to turn it off.
 * - externalPaymentLinksEnabled(): DIGITAL items (AI credits, platform
 *   subscription, donations, paid apps, upgrades). Off by default and no screen
 *   renders anything for it; flip NEXT_PUBLIC_EXTERNAL_PAYMENT_LINKS=1 only if
 *   Google later allows link-outs for digital goods.
 */
export const EXTERNAL_FEE_LINKS: boolean = process.env.NEXT_PUBLIC_EXTERNAL_FEE_LINKS !== "0";
export const EXTERNAL_PAYMENT_LINKS: boolean = process.env.NEXT_PUBLIC_EXTERNAL_PAYMENT_LINKS === "1";

export function externalFeeLinksEnabled(): boolean {
  return EXTERNAL_FEE_LINKS;
}

export function externalPaymentLinksEnabled(): boolean {
  return EXTERNAL_PAYMENT_LINKS;
}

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

/** Open a URL in the device's system browser (never inside the app's WebView). */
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

/** A fee pay link issued by our backend: https://eduignite.online/pay/<token>. */
export function isFeePayUrl(url: unknown): url is string {
  if (typeof url !== "string" || !isAllowedExternalUrl(url)) return false;
  return new URL(url).pathname.startsWith("/pay/");
}

/** Open a school-fee pay page in the system browser. Refuses unless fee link-outs are on. */
export async function openFeePaymentLink(url: string): Promise<void> {
  if (!externalFeeLinksEnabled()) throw new InAppPaymentsDisabledError();
  if (!isFeePayUrl(url)) throw new Error("Blocked external URL");
  await openExternalBrowser(url);
}

/** Open a payment page for a DIGITAL item. Refuses unless that switch is on (it is not). */
export async function openPaymentLink(url: string): Promise<void> {
  if (!externalPaymentLinksEnabled()) throw new InAppPaymentsDisabledError();
  await openExternalBrowser(url);
}
