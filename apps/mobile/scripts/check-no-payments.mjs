#!/usr/bin/env node
/**
 * Google Play Payments-policy regression check for the Android build.
 *
 * The Android app must contain no purchase experience and no call to a
 * payment-initiation endpoint. This script fails (exit 1) when either the
 * source (`src/`) or, with `--out`, the exported site (`out/`) contains a
 * forbidden endpoint or a forbidden user-visible phrase.
 *
 *   node scripts/check-no-payments.mjs            # scan src/
 *   node scripts/check-no-payments.mjs --out      # scan src/ and out/
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";

export const FORBIDDEN_ENDPOINTS = [
  "/fapshi/",
  "fapshi",
  "/support/contributions/collect",
  "/support/contributions/payment-status",
  "/ai/credits/purchase",
  "/ai/credits/pricing",
  "school-subscription",
  "app-purchase",
];

// Case-insensitive phrases that sell, price or instruct payment for digital goods.
export const FORBIDDEN_PHRASES = [
  "buy credits",
  "buy ai credits",
  "purchase credits",
  "purchase additional credits",
  "pay now",
  "pay school subscription",
  "pay licenses",
  "pay subscription",
  "activate license now",
  "continue to payment",
  "re:[\"'`>]subscribe\\b",
  "upgrade plan",
  "upgrade your",
  "donate",
  "support our vision",
  "contribute via mobile money",
  "approve the payment on your phone",
  "prompt on your phone to approve",
  "mobile money number",
  "renew to continue",
  "re:[\"'`>]get app[\"'`<]",
  "price per credit",
  "annual charge",
];

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const SRC_EXT = new Set([".ts", ".tsx"]);
const OUT_EXT = new Set([".html", ".js", ".json", ".txt"]);

/** Return `{ file, needle }` hits for the given text. Exported for the unit test. */
export function scanText(text, file) {
  const lower = text.toLowerCase();
  const hits = [];
  for (const needle of [...FORBIDDEN_ENDPOINTS, ...FORBIDDEN_PHRASES]) {
    const found = needle.startsWith("re:") ? new RegExp(needle.slice(3), "i").test(text) : lower.includes(needle);
    if (found) hits.push({ file, needle });
  }
  return hits;
}

function scanDir(dir, exts, skip = () => false) {
  const hits = [];
  if (!existsSync(dir)) return hits;
  for (const file of walk(dir)) {
    if (!exts.has(extname(file)) || skip(file)) continue;
    hits.push(...scanText(readFileSync(file, "utf8"), relative(root, file)));
  }
  return hits;
}

function main() {
  const scanOut = process.argv.includes("--out");
  // The capability helper and this check legitimately name what is forbidden;
  // test files assert on forbidden strings.
  const skipSrc = (f) => /\.test\.tsx?$/.test(f) || f.endsWith("platform-capabilities.ts");
  const hits = scanDir(join(root, "src"), SRC_EXT, skipSrc);
  if (scanOut) {
    if (!existsSync(join(root, "out"))) {
      console.error("check-no-payments: out/ does not exist; run `npm run build` first.");
      process.exit(2);
    }
    hits.push(...scanDir(join(root, "out"), OUT_EXT));
  }
  if (hits.length) {
    console.error(`check-no-payments: ${hits.length} forbidden reference(s) found:`);
    for (const h of hits) console.error(`  ${h.file}: "${h.needle}"`);
    process.exit(1);
  }
  console.log(`check-no-payments: OK (${scanOut ? "src + out" : "src"})`);
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) main();
