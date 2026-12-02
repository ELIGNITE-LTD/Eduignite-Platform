# Publishing the Android app on Google Play

The Play Store needs an Android App Bundle (`.aab`), not an APK. The mobile build workflow can produce one.

## Make the bundle
1. GitHub, Actions, **Build mobile app**, **Run workflow**. Choose the branch to build (normally `main`) and tick **play_bundle**.
2. When it finishes, open the run and download the artifact `eduignite-play-bundle-<version>` (kept 14 days). Unzip it to get `eduignite-play-<version>.aab`.
3. The run log has a section "Check what is inside the bundle": the version code, the SDK levels, and a list of required parts (manifest, web assets, resources, code, signature). The run fails if any part is missing.

A Play build never publishes to the website, the download host or the backend, and it does not create a GitHub release.

## Before uploading, check these in the log
- **versionCode** must be higher than the highest code already uploaded to any Play track. If it is not, change the numbering before building.
- **targetSdkVersion** must meet Google Play's current requirement for new apps and updates. The Play bundle build already raises it to 35 if the generated project is lower; check the log line to confirm.
- **Signing key**: the bundle is signed with the release key stored in the repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`). With Play App Signing, this must be the **upload key** registered for the app. If the first upload was signed with a different key, Play rejects the file.

## Upload
Play Console, the app, Testing (closed) or Production, Create new release, upload the `.aab`, add release notes in English and French, review, roll out.

## Console items that are not part of the file
- Store listing: short and full description (English and French), 512 px icon, 1024x500 feature graphic, phone screenshots.
- Privacy policy URL: `https://eduignite.online/privacy`.
- Data safety form and content rating questionnaire. The app is used by students, so also complete the Target audience and content section.
- App access: sign-in details for Google's reviewers (a demo school account with fake data).
- Payments declaration: the app contains no in-app purchases. School fees are real-world services; digital items (AI credits, subscriptions) are not sold or linked in the Android app.
- Account deletion: the policy requires a way to request deletion of an account and its data, inside the app and on the web.
