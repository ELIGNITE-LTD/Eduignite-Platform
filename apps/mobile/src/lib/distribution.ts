/**
 * Where this build of the app is installed from, baked in at build time by the mobile workflow:
 *   "play" - the Google Play bundle. Play installs and updates the app, so the app must never download or install an
 *            APK itself (Google Play policy: an app from Play may only be updated through Play, and the
 *            REQUEST_INSTALL_PACKAGES permission is not allowed for an app like this).
 *   "apk"  - the APK downloaded from eduignite.online, which updates itself through the in-app download + install flow.
 */
export const IS_PLAY_BUILD = process.env.NEXT_PUBLIC_DISTRIBUTION === "play";

export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=online.eduignite.app";
