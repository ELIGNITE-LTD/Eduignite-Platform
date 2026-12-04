#!/usr/bin/env bash
# Sets the GitHub variables, secrets and environment the "Desktop - Microsoft Store package" workflow needs.
# Run it on YOUR computer, after you have a Partner Center account and the values from docs/MICROSOFT_STORE.md.
# Needs the GitHub CLI (https://cli.github.com) signed in with admin rights on the repository:  gh auth login
# Secret values are typed hidden and go straight to GitHub. Never paste them in a chat.
set -euo pipefail

REPO="${REPO:-ELIGNITE-LTD/Eduignite-Platform}"

command -v gh >/dev/null || { echo "Install the GitHub CLI first: https://cli.github.com"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run 'gh auth login' first."; exit 1; }

ask() {   # ask <label> -> value (visible)
  local v=""
  while [ -z "$v" ]; do read -r -p "$1: " v; done
  printf '%s' "$v"
}
ask_secret() {   # ask_secret <label> -> value (hidden)
  local v=""
  while [ -z "$v" ]; do read -r -s -p "$1 (hidden): " v; echo >&2; done
  printf '%s' "$v"
}

echo "== Variables (Partner Center > your app > Product management > Product identity) =="
gh variable set MS_STORE_IDENTITY_NAME          --repo "$REPO" --body "$(ask 'Package/Identity/Name')"
gh variable set MS_STORE_PUBLISHER              --repo "$REPO" --body "$(ask 'Package/Identity/Publisher (starts with CN=)')"
gh variable set MS_STORE_PUBLISHER_DISPLAY_NAME --repo "$REPO" --body "$(ask 'Publisher display name')"

echo
echo "== Secrets (Azure AD app registered in Partner Center > Account settings > Tenants) =="
for pair in \
  "MS_STORE_TENANT_ID|Azure AD tenant ID" \
  "MS_STORE_CLIENT_ID|Azure AD application (client) ID" \
  "MS_STORE_CLIENT_SECRET|Client secret value" \
  "MS_STORE_SELLER_ID|Seller ID (Account settings > Organization profile > Legal info)" \
  "MS_STORE_PRODUCT_ID|Store ID of the app (12 characters)"; do
  name="${pair%%|*}"; label="${pair#*|}"
  ask_secret "$label" | gh secret set "$name" --repo "$REPO"
done

echo
echo "== Environment 'microsoft-store' with you as the required reviewer =="
ME_ID="$(gh api user --jq .id)"
gh api -X PUT "repos/$REPO/environments/microsoft-store" --input - >/dev/null <<JSON
{"reviewers":[{"type":"User","id":$ME_ID}]}
JSON

echo
echo "Done. Run the workflow here:"
echo "  https://github.com/$REPO/actions/workflows/desktop-store.yml"
echo "Nothing ticked = build only. Tick 'submit' for a draft in Partner Center, 'commit' as well to send for certification."
