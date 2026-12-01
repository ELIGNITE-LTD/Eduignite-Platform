# Offline and desktop programme: handoff and progress

Read this first when a session restarts. It is the source of truth for what is done, what is next and the rules. Update it at the end of
every working block and commit it (docs-only changes do not deploy).

## The goal (from the owner)

One EduIgnite app for every school level (secondary and primary first). At setup the school chooses **online** or **completely offline**.
Completely offline needs the **Companion** phone app (licence activation, updates, backups). If possible one school can use the offline
edition on **many computers**. The online mobile and desktop apps must do as much as possible **with no connection**. The end product is the
final **master desktop app**, set up to be published on the **Microsoft Store**. The owner will create the Microsoft account later and connect it;
once connected, publishing is done at once. Keep working, testing and merging without being asked.

Design and decisions: `docs/OFFLINE_ARCHITECTURE.md`.

## Rules

- Never ask for or accept passwords, tokens or private keys in chat. Anything secret goes into GitHub repository secrets or variables that the
  owner sets, and workflows read them. The repo is public: never commit secrets, data, backups or videos; keep Actions logs free of secrets.
- Merging changes under `backend/**` or `apps/website/**` deploys to production. Verify (tests, and `next build` for the website) before merging.
  Nothing may change for a school that stays online.
- Commits are authored as NDIMIH BOCLAIR NGHOCHU by the repo config (do not use `-c user.name`). End commit messages with the
  `Co-Authored-By` and `Claude-Session` lines, and PR bodies with the Claude Code footer. Pull requests are opened with
  `gh api repos/ELIGNITE-LTD/Eduignite-Platform/pulls` (GraphQL is blocked).
- Queued offline work is never deleted; money-moving and sign-in requests are never queued; one account's data is never shown to another.
- Do not claim something works unless it was run.

## Status

| Area | State |
|---|---|
| Architecture plan | done (`docs/OFFLINE_ARCHITECTURE.md`) |
| Registry declares offline support per module | done, merged (PR 269) |
| Online apps offline layer (account-bound outbox, sign-in pause, offline pack, longer cache, status, settings card) | merged (PR 270), website build verified |
| Microsoft Store packaging of the desktop app (MSIX, workflow, Store submission) | not started |
| Local Engine (same REST contract over encrypted SQLite), secondary and primary | not started |
| School server mode (many computers on the school network) | not started |
| Unified first-run setup (online or offline, level, Companion activation) | not started |
| Companion narrowed to licence and update bridge | not started |
| Desktop and mobile build from the website source (retire copies) | not started |

## Next steps, in order

1. Merge PR 270 after the website build passes; confirm the deploy is healthy.
2. Microsoft Store packaging: add an MSIX (`appx`) target to `apps/desktop/electron-builder.yml` driven by repository variables
   `MS_STORE_IDENTITY_NAME`, `MS_STORE_PUBLISHER`, `MS_STORE_PUBLISHER_DISPLAY_NAME`; a Windows workflow that builds the package as an artifact;
   Store logo set; disable electron-updater in the Store build; a Partner Center submission workflow that reads
   `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_STORE_APP_ID` secrets and is manual-dispatch only. Write `docs/MICROSOFT_STORE.md`
   telling the owner exactly what to create and which secrets to set.
3. Runtime API base switch in the UI client (so the same UI can talk to a local engine), then the Local Engine for the first modules
   (schools, users, students, attendance, grades, fees, announcements), with parity test vectors generated from the cloud.
4. School server mode, unified setup wizard, Companion bridge, then consolidation of the copies.

## Other threads that are still open

- Commercial v2 (motion graphics) English and French in the Studio: see `docs/STUDIO.md`. Stages: `request-commercial`, `request-commercial-fr`, `peek`.
- Google Play: final AAB needs the signing key used in the closed test and the current version code from the owner.
- Migration cleanup: remove the `MIGRATION_SSH_KEY` secret and the `gh-migration` key on both servers, raise the DNS TTL, keep the old server stopped for a week.
- WhatsApp outreach: waiting on the owner's Meta template and credentials.
- Refresh tokens last 7 days (`backend/config/settings/base.py`): a school offline longer than that must sign in again when back online.
  The outbox waits safely; consider a longer lifetime for installed apps.
