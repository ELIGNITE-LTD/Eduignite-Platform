# Publishing the EduIgnite desktop app on the Microsoft Store

The repo can build the Store package and submit it for you once you connect a Partner Center account. Nothing is submitted until you
set the values below and run the workflow yourself.

## What you do once

1. **Create the developer account.** Go to Partner Center (partner.microsoft.com/dashboard) and register as a developer, as an individual or a company.
   A company account needs identity verification, which can take a few days. Check the current registration fee there.
2. **Reserve the name.** Apps and games > New product > MSIX or PWA app > reserve "EduIgnite".
3. **Create the first submission by hand.** Fill in the store listing (category Education, English and French descriptions, at least one
   screenshot of 1366x768 or larger, age rating questionnaire, privacy policy URL, support email info@eduignite.online) and the pricing
   (free). Microsoft's submission tools can only update a product that already has a first submission started in Partner Center.
   In the certification notes, give a demo sign-in so the testers can get past the login page.
4. **Copy the three identity values** from Partner Center > your app > Product management > Product identity, and add them in GitHub
   (Settings > Secrets and variables > Actions > **Variables**):
   - `MS_STORE_IDENTITY_NAME`  (Package/Identity/Name)
   - `MS_STORE_PUBLISHER`  (Package/Identity/Publisher, looks like `CN=...`)
   - `MS_STORE_PUBLISHER_DISPLAY_NAME`
5. **Let GitHub talk to Partner Center.** In Partner Center > Account settings > Tenants, associate an Azure AD tenant, then register an
   Azure AD application with the Manager role and create a client secret. Add these in GitHub as **Secrets** (never paste them in chat):
   - `MS_STORE_TENANT_ID`, `MS_STORE_CLIENT_ID`, `MS_STORE_CLIENT_SECRET`
   - `MS_STORE_SELLER_ID` (Partner Center > Account settings > Organization profile > Legal info)
   - `MS_STORE_PRODUCT_ID` (the Store ID of the app, 12 characters, on the app's overview page)
6. In GitHub create an **Environment** called `microsoft-store` and add yourself as a required reviewer, so nothing is submitted without your approval.

## Publishing

Run the workflow **Desktop - Microsoft Store package** from the Actions tab:
- With nothing ticked it builds the package and keeps it as a download (a TEST package if the identity variables are not set).
- Tick **submit** to upload it to Partner Center as a draft submission, which you review there.
- Tick **commit** as well to send it straight for certification. Certification usually takes 1 to 3 days.

## What the Store build does differently

- It is an MSIX-family package signed by Microsoft on submission, so you do not buy a code-signing certificate.
- The in-app updater is off: the Store updates the app. The direct-download installer on the website keeps its own updater.
- The package identity comes from your Partner Center account, so a build made without it can never be submitted.

## Known risks to check on the first real run

- The app starts its own local web server from inside the package. A Store package is read-only, so anything that server tries to write
  into its own folder fails. Open the installed app from the Store build and check sign-in, dashboards and PDF export.
- Microsoft's tools search for `.msix`; the workflow renames electron-builder's `.appx` output (same format) to match. If Partner Center
  rejects the package, run the Windows App Certification Kit on the artifact and send me the report.
- Digital goods: keep the same rule as Google Play. The desktop app must not sell digital items inside the app unless the Store policy allows it.
