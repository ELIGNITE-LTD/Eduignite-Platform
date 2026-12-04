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
| Microsoft Store packaging of the desktop app (MSIX, workflow, Store submission) | DONE and verified: the workflow `Desktop - Microsoft Store package` builds a 298 MB test package on a Windows runner (run 46745436030). Waiting for the owner's Partner Center identity (variables) and credentials (secrets) per `docs/MICROSOFT_STORE.md`, then run it with submit ticked. Not yet verified: the installed package running (read-only install folder) |
| Local Engine (same REST contract over encrypted SQLite), secondary and primary | merged (PR 274, 276): `apps/local-engine` has 56 contract tests: sign-in, me, students (+summary, honour roll, class list), school, classes, sections, subjects, staff, users, fee structures, announcements, attendance (sessions, records, summary), sequences, marks, setup checklist and the shared-screen endpoints. The real web UI signs in and renders its dashboard against it. NEXT: WRITES (see below) |
| School server mode (many computers on the school network) | engine side merged (PR 315); the joining computer now pairs with a one-time code and sends its device token (shell), and the school administrator has a School network card (Profile) to make codes, see and remove computers. Not yet: automatic discovery (mDNS) and HTTPS on the LAN |
| Unified first-run setup (online or offline, level, Companion activation) | first-run chooser merged (PR 279: Online, Completely offline with level, School network); the licence gate (first year free, signed certificates) is in the engine. Not yet: the Companion QR activation screen |
| Companion narrowed to licence and update bridge | not started |
| Desktop and mobile build from the website source (retire copies) | desktop done: `scripts/assemble-shell.mjs` builds `apps/desktop/src` from `apps/website/src` plus `apps/desktop/overlay` (the few desktop-only files and edits); a workflow keeps it in step on every website change. Mobile still a separate copy (next) |

## Local Engine design (decided while building it)

- The engine's database is **cloud-shaped**: `python manage.py export_local_schema` generates SQLite DDL and column metadata from the Django models
  listed in `LOCAL_MODELS` (`backend/apps/offline_licensing/management/commands/export_local_schema.py`) into
  `apps/local-engine/src/db/schema/`. A backend test fails when the committed schema is out of date. Add a model to `LOCAL_MODELS` when the engine
  starts to support it, then regenerate. The old `apps/offline-desktop` schema is retired (that app never shipped).
- Cloud response shapes are recorded by `backend/apps/studio_demo/tests/test_dump_contract.py` into `apps/local-engine/contract/shapes.json`
  (`DUMP_API_CONTRACT=... pytest ...`; add endpoints to `ENDPOINTS` first). Engine tests compare their answers to those shapes, so the shared UI
  cannot tell the engine from the cloud. Handlers are written until their shape test passes.
- Passwords use Django's `pbkdf2_sha256` format so a school moved to the cloud keeps working accounts. IDs are 32-hex UUIDs in storage, dashed in JSON.
- Transport swap happens in the desktop shell: in offline mode Electron redirects requests for `https://api.eduignite.online/api/v1/*` to the engine
  (`http://127.0.0.1:34614/api/v1/*`, or the school server's address for other computers), so the web UI needs no change.

## How to drive the real UI against the engine (the loop that finds what is missing)

1. `cd apps/website && NEXT_PUBLIC_API_URL=http://127.0.0.1:34614/api/v1 NEXT_PUBLIC_APP_URL=http://127.0.0.1:34613 npx next build` (about 8 minutes; it overwrites `.next`).
2. Start the engine on 34614 with a seeded school (`tests/helpers.ts` `seed`), and `npx next start -p 34613` in `apps/website`.
3. Drive it with Playwright (sign in as DEMO-ADMIN / Demo@Studio2026, visit `/dashboard/...`) and list every API call that is 4xx. Each one is an endpoint to add:
   record its cloud shape (add to `ENDPOINTS` in `backend/apps/studio_demo/tests/test_dump_contract.py`, run with `DUMP_API_CONTRACT`), implement the handler,
   add it to `tests/shapes.test.ts`. Literal routes win over `{id}` routes automatically.
4. Remaining read gaps seen: `/students/students/` filters, `fees/student-school-fees` real data (currently empty), payments list, timetable, exams.

## WRITES in the engine

DONE (PR 279, 280; 81 tests): students (create, patch, delete), attendance (daily register, bulk record), marks and sequences, school setup (`/setup/`),
secondary class ladder quick-setup, typed class subjects (custom/copy), subject teacher across classes, staff accounts (PR 282, matricules like the cloud, temporary password shown once), announcements create/edit/delete (PR 283). 87 engine tests. The first-run chooser (online / offline / school
network) and the school-network menu are in the desktop shell (PR 279); the Windows Store build passes with the engine smoke test.

STILL TO BUILD, in this order: fee structures and cash/bank payments with receipts, 
bulk pupil upload, classes CRUD (class masters), primary/basic-education setup paths, then licensing/sync/backup.

Original list, for reference:

students (create, patch, delete, bulk), hierarchy setup (quick setup, classes, sections, class subjects, class masters), staff accounts (create users with
matricule generation `backend/apps/users/matricules.py`), attendance (create sessions with records, idempotent by `client_ref`), marks (bulk create/update by
sequence), fee structures and cash/bank payments with receipts, announcements. For each: read the cloud view/serializer, port its validation, add tests that
compare the response shape and check the effect in the database. Use `insertRow` (fills Django defaults from `cloud_shaped.meta.json`).

## Next steps, in order

1. Merge PR 270 after the website build passes; confirm the deploy is healthy.
2. Microsoft Store packaging: add an MSIX (`appx`) target to `apps/desktop/electron-builder.yml` driven by repository variables
   `MS_STORE_IDENTITY_NAME`, `MS_STORE_PUBLISHER`, `MS_STORE_PUBLISHER_DISPLAY_NAME`; a Windows workflow that builds the package as an artifact;
   Store logo set; disable electron-updater in the Store build; a Partner Center submission workflow that reads
   `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_STORE_APP_ID` secrets and is manual-dispatch only. Write `docs/MICROSOFT_STORE.md`
   telling the owner exactly what to create and which secrets to set.
3. Local Engine writes (above). The desktop shell already starts the engine in offline mode (`EDUIGNITE_MODE=offline` for testing; the first-run chooser is task 6).
4. School server mode, unified setup wizard, Companion bridge, then consolidation of the copies.

## Other threads that are still open

- Commercial v2 (motion graphics) English and French in the Studio: see `docs/STUDIO.md`. Stages: `request-commercial`, `request-commercial-fr`, `peek`.
- Google Play: final AAB needs the signing key used in the closed test and the current version code from the owner.
- Migration cleanup: remove the `MIGRATION_SSH_KEY` secret and the `gh-migration` key on both servers, raise the DNS TTL, keep the old server stopped for a week.
- WhatsApp outreach: waiting on the owner's Meta template and credentials.
- Refresh tokens last 7 days (`backend/config/settings/base.py`): a school offline longer than that must sign in again when back online.
  The outbox waits safely; consider a longer lifetime for installed apps.

## Block: French default and French tutorial (2026-12-02)

- PR 295: francophone schools open in French by default (`SchoolLanguageSync`; a language chosen by hand always wins; bilingual schools are not changed).
  `subsystem` is now returned in the school info of the user serializer. 1,600+ exact French phrases in `src/lib/french-screen-phrases.ts`
  (students, staff, classes, subjects, fees, marks, report cards, transcripts, timetable, parent view, school request form).
  About 2,900 strings on founder/admin pages are still English (list kept in the session scratchpad); translate them in later blocks.
- Studio French tutorial: `stud-open` locator now matches the translated "Register Élève" button (PR 293); new `request-about` step fills the upgraded request form.
  Stage `request-test-fr` queues the job; follow it with `jobs` and `peek`. Job f6a194d5 was queued after the install of PR 295.
- Open: confirm the French tutorial reaches Ready; calibrate brief duration estimates (brief job took 381 s against 151 s estimated).

## Block: fees and payments offline (2026-12-02)

- PR 297: `apps/local-engine/src/api/fees.ts`: fee structure create/edit/delete (class's section wins, unique name per year, year defaults to the school year),
  payments (record for a pupil record or login, instalments allowed, overpay and already-paid refused, pending counts), confirm into `REC-YYYYMMDD-NNNNN`
  receipts, reject. Tests in `tests/fees.test.ts` (90 engine tests pass).
- Not yet offline: invoices, crediting the pupil's school-fee ledger (`student-school-fees` stays neutral), parent notification, QR verification, Fapshi.
- Next: bulk pupil upload, classes CRUD, primary setup paths, then licensing/sync/backup.

## Block: bulk upload and classes offline (2026-12-02)

- Bulk pupil upload (`/students/students/bulk_upload/`): list text or form upload, header optional, `,` `;` tab `|`, per-row results. The engine now parses multipart forms (`parseMultipart` in `src/http/server.ts`). Activation-matricule batches stay online-only.
- Classes (`src/api/classes.ts`): create, rename (pupils follow), move section, class master from staff, remove only when empty of pupils and marks. Class levels (nursery/primary) are refused until the primary setup lands.
- 93 engine tests pass. Next: primary/basic setup paths (levels, streams, one-section schools), then licensing/sync/backup.

## Block: class levels and streams offline (2026-12-02)

- `apps/local-engine/src/api/levels.ts` and `src/domain/levels.ts`: ladders (Nursery 1 to Class 6; Petite section to CM2), seeded lazily per section language,
  level create/rename/reorder/delete, `assign-level`, and classes as streams of a level ("CP A"). A typed name ("CE1 B") finds its level; renaming a level renames its classes and pupils' class labels.
- `serializeClass` now returns `level`, `level_name`, `level_order`. 95 engine tests pass.
- Next: primary quick setup (one call that creates sections, levels and first streams like the cloud `quick-setup` for basic schools), then licensing/sync/backup.

## Block: French tutorial video and French screens (2026-12-02)

- The French school-setup tutorial (job f6a194d5, 506 s, laptop and phone) reached Ready after the `stud-open` locator fix (PR 293) and the `request-about` step (PR 295). It walks through request, login, onboarding, sections and classes, subjects, staff and pupils.
- Contact-sheet check showed the demo app was still on an older build: request form heading read "Request a Ecole account" and the onboarding, staff and pupil dialogs were English. Cause: `install` builds images but only `start` recreates containers, and `start` is skipped when load > 3.0. Always run `start` after `install` once the queue is idle.
- PR 306 adds 126 exact French phrases (founder schools page and Onboard Institution dialog, public primary/secondary pages, school directory). About 2,700 strings on other founder/admin pages remain English.
- `peek` now samples one frame every 40 s (whole video) in a smaller sheet; the old 6 s sampling returned nothing for long videos.
- Open: re-record the French tutorial on the rebuilt demo (queue `request-test-fr` after `install` + `start`), then `peek` to confirm every dialog is in French; keep translating admin pages.

## Block: licence gate in the engine (2026-12-02)

- `apps/local-engine/src/licence/licence.ts` (+ `src/api/licence.ts`): the engine itself enforces the offline licence. First-year-free term stamped once; a signed certificate
  (ECDSA P-256 / SHA-256 over canonical JSON, embedded public key in `src/licence/public-key.ts`, same key as `offline-desktop`) is checked against the school and the device;
  7 days of grace; then read-only: reads work, writes return 403 `licence_read_only`; a clock wound back more than 5 minutes also means read-only. State lives in `engine_licence`.
- Endpoints: `GET /offline/licence/status/`, `GET /offline/licence/device/` (device id and school id for the activation challenge), `POST /offline/licence/activate/` (school admin).
  The shell can set `EDUIGNITE_DEVICE_ID` (hardware based); otherwise an id is derived from a random install id.
- 100 engine tests pass. Not yet: the Companion QR challenge/redeem flow end to end, the desktop Licensing page calling these endpoints, and renewal reminders in the UI.
- Studio: `start` after `install` is mandatory (the worker keeps old topic code and the demo keeps the old frontend until the containers are recreated). It is skipped when load > 3.0, so retry until it prints "stack started".
- Next: backup (encrypted export/import of the engine database, restore check), then LAN school-server mode, then the desktop/mobile publishing prep.

## Block: backups in the engine (2026-12-02)

- `apps/local-engine/src/backup/backup.ts` and `src/api/backup.ts` (school administrator only): `GET/POST /offline/backups/`, `POST /offline/backups/{name}/verify/`, `POST .../restore/`, `DELETE .../`.
  A backup is a consistent copy made with `VACUUM INTO` while the engine runs, still encrypted with the school's key (a backup is useless without `school.key`: keep them on different media).
  Each has a manifest with its sha256; the last 30 are kept. Verify opens the copy with the key, checks the hash and `PRAGMA integrity_check`, and returns row counts.
- Restore is staged: it checks the backup, saves the current data as a `beforerestore` backup, copies the file to `restore-pending.sqlite`; the next start swaps it in before the database is opened
  (`applyPendingRestore`) and keeps the old file as `school.before-restore.sqlite`. 101 engine tests pass.
- Not yet: a scheduled automatic backup (daily, on close), copy-out to a USB drive or Companion upload, and the Backup page in the desktop UI.
- Studio tutorial fixes found by the French run: Submit label (PR 309) and the consent box now found by id because the request form has module checkboxes (PR 312).

## Block: automatic backup and school server mode (2026-12-02)

- Automatic backup (`startAutoBackup` in `src/backup/backup.ts`): first check one minute after the engine starts, then every 6 hours; a backup labelled `auto` is made when the newest is over a day old.
  It never throws and stops on close. `EDUIGNITE_AUTO_BACKUP=off` (or `autoBackup: false`) disables it.
- School server mode (`src/lan/pairing.ts`, `src/api/server-mode.ts`): `EDUIGNITE_SERVER_MODE=on` makes `main.ts` listen on `0.0.0.0` (otherwise loopback only).
  A request from another machine needs the header `X-EduIgnite-Device: <token>` of a paired device (403 `device_not_paired` otherwise); requests from this computer are never gated.
  Pairing: the school administrator calls `POST /offline/server/pairing-code/` (a one-time `XXXX-XXXX` code, 10 minutes); the other computer calls `POST /offline/pair/` with the code and a device name and receives a token
  (only its sha256 is stored). Wrong codes are rate limited per client (5 in 10 minutes, then 429). `GET /offline/server/devices/` lists, `DELETE /offline/server/devices/{id}/` revokes,
  `GET /offline/server/status/` gives the addresses to type on the other computers, `GET /offline/server/info/` is public (school name) for a connection check.
- 104 engine tests pass. Not yet: the UI for pairing (administrator page and the "connect to school server" screen on other computers), automatic discovery on the network (mDNS), HTTPS on the LAN, and keeping the device token in the browser client.
- Next: desktop and mobile publish prep (Microsoft Store MSIX, Play Store AAB) and the unified first-run wizard.

## Block: French quality, tutorial video, store builds (2026-12-02)

- French translator (`apps/website/src/lib/i18n-context.tsx`): it now watches the whole page, not only its wrapper. Dialogs, dropdowns and menus render under `<body>` and were never translated (PR 323).
  The guard that keeps people's and schools' names untranslated also caught two or three capitalised UI words (Onboard Institution, Create Staff Account, Far North, ICT Coordinator); it now also respects the French screen phrases (PR 326).
- Phrases (`src/lib/french-screen-phrases.ts`): request page intro, consent, options and regions; about 140 whole-sentence translations for the marketing home page and the main navigation (PR 327). Word-by-word fallback gives mixed text, so exact sentences are needed.
  Local check: run `NEXT_PUBLIC_API_URL=http://127.0.0.1:9/api/v1 npx next dev -p 3111` in `apps/website`, open a page with `localStorage.eduignite_lang=fr` in Playwright and print `document.body.innerText`. Pages behind login (dashboard) need the backend and are checked in the Studio video.
  Not yet translated: About, Contact and most other marketing pages, and about 2,700 founder and admin strings.
- Studio tutorial (`secondary_setup_school.py`): because dropdowns are now translated, exact English option names must list the French label too (`=Principal|Proviseur . Directeur`, `PTA|APEE`) (PR 324). `peek` prints the job folder and sheets for one job (PRs 318 to 321).
- Studio deploy lesson: `install` is slow on a loaded server (about 40 minutes on 2 December). The workflow group cancels pending runs when a newer one is dispatched, so never loop `start` while `install` is running. Wait for install, then `start`.
- Play Store: the bundle build now raises the Android target and compile SDK to 35 (Capacitor 6 scaffolds 34, below Google Play's requirement); verified in the build log (PR 317). The Microsoft Store test package builds.

## Block: Studio variety, marks and report-card tutorials, lighter videos (2026-12-02)

- Why the same video kept coming: only one topic was registered and the daily planner excludes recent ones, so it repeated. There are now 3 tutorials and 5 commercials, each in English and French
  (16 videos). `plan_daily` picks never-produced (topic, language) pairs first (tutorials before commercials, default language first), then the one produced longest ago; 14-day window for
  tutorials, 10 for commercials. Test `test_every_day_is_a_different_video` proves 14 days give 14 different videos.
- New tutorials (`studio_engine/topics/teacher_enter_marks.py`, `principal_report_cards.py`; slugs `secondary-teacher-marks`, `secondary-principal-report-cards`; migration `0007_seed_more_topics`, which renames the two old planned rows):
  teacher: class cards, term/sequence, counters, the sheet, PDF download, scan/import dialog (paper scan, Excel/CSV, paste) with the review step, manual entry with auto-save, Save marks, AI marking, My Marks Summary;
  principal: Academic Governance (deadline, cycles), class control room, Sequence 1, one student's card explained part by part, whole-class PDF, publish, then the QR scan page (`goto_verify` driver op).
  French runs use the francophone class (6ème) and French phrases (`french-screen-phrases.ts`, +170 entries). Both pass the local dry run in English; French check below.
- Two real bugs found by recording the QR scan: (1) a sequence report card's QR had an empty academic-year segment (`//`) that browsers collapse, so the scan said "Not valid"; the year now comes from the sequence;
  (2) admission numbers containing `/` (like LBM/26/003) broke the public verify route; the URL patterns now accept them (`apps/grades/views.py`, `utils.py`).
- Commercials (`studio_engine/motion/commercial.py` registry + `scripts.py`): `commercial-eduignite`, `commercial-report-cards`, `commercial-teachers`, `commercial-fees-families`, `commercial-school-records`;
  all claims are things the demo footage shows (no invented figures or testimonials). New footage clips: tmarks, rcard, verify, idc, trans, web.
- Lighter videos: compression profile 2 (CRF 30, 24 fps, capped 900k, 1280 px long side), auto-queued after every render, redoes stuck and older-profile videos (PR 329).
- Workflow stages `request-tutorials` (marks + report cards, EN+FR) and `request-commercials-more` (four commercials, EN+FR); duplicates are skipped.
- French lesson (PR 331): hand-written phrases (`french-screen-phrases.ts`) now win over a machine translation that arrives later from the provider (`translateRuntimeText`, `translateText`), and text that a component builds
  from several pieces (`Scan {unit}s from ...`) must be one template string, because the translator matches whole text nodes only. Verified by recording both tutorials in French (laptop); phone checked in English.
  Still mixed in French: sentences with a class name or sequence glued in (for example "Sequence 1 - First Term. Sequence report cards use the selected sequence only.") and the small footer count line of the scan dialog.
- Deploy: `install` of the studio server was dispatched from main after PR 332 (the teacher tutorial must wait for the class list on phones, where the sidebar is hidden). After it: `startloop.sh`, then `compress-all`,
  `request-tutorials`, `request-commercials-more`, `peek`, `media-check`.
- Studio server lessons (2026-12-03, PRs 335, 336, 338 and workflow stages):
  - The public verify page (`public-verify.ts`) no longer guesses `https://api.<host>` for a host without a dot; in the demo stack (`demo-frontend`) that guess was blocked by the Studio guard and failed the report-card tutorial and commercial.
  - A French commercial froze mid-render with an idle worker (no timeout around `page.evaluate`), so the 3 h guard never ran because the hung task held the only studio worker. Fixes: bounded image/frame waits in `stage.js`, a 60 s limit and one retry per frame in `render.py` (fails fast with "The stage stalled at Xs"), stuck-job rule and task limits raised to 6 h.
  - New workflow stages: `running` (job being rendered + container CPU), `failures` (error tail of failed jobs), `fail-running` (fail a hung job by hand after `stop`), and `peek` now shows the newest finished video.
  - Checked on the server: compression takes a finished commercial from 19 MB to 2.2 MB (laptop) and 20 MB to 2.3 MB (phone), older tutorials from about 30 MB to 10-12 MB; the job points at the light file for streaming and download. Renders take about 1 to 1.5 h per job; do not run `compress-all` while rendering.

## Block: joining a school server (2026-12-03)

- Desktop shell (`apps/desktop/electron`): `setup:client` now takes the address, a pairing code and a computer name; it swaps the one-time code for a device token with `POST /offline/pair/`, keeps the token in `mode.json`, and `installDeviceHeader` adds `X-EduIgnite-Device` to every request for that school server only (`deviceHeader` in `mode.js`, 2 new tests, 13 pass).
  `setup.html` asks for the code. Without a code the join is refused with a clear message.
- School network card (`src/components/offline/school-network-card.tsx`, on the Profile page of the school administrator, only on the school computer in offline mode): address of the computer, "Add a computer" shows a one-time code, list of connected computers with a remove button, and a hint to turn sharing on from the School menu.
- Why a code needs the administrator to sign in: the code lets a computer read all the school's records, so it cannot come from the unlocked menu.
- Still open for school networks: mDNS discovery (type no address), HTTPS on the LAN, and the Companion QR activation screen.


### Local Engine: Enter Marks loader (2026-12-03)
`GET /grades/grades/teacher_grade_sheet/` now exists offline (same response shape as the cloud: classes, terms, sequences, students with marks, summary, scale). Teachers can open the Enter Marks page and save marks with `bulk_create`. Next: class_results, report_card, statistics, honour roll, publish.


### Local Engine: class results (2026-12-03)
`GET /grades/grades/class_results/` works offline (sequence or term view, weighted averages, ranks for admins; teachers see only their own subjects, no ranks). Averages and ranks live in `src/api/results.ts` for reuse by report_card, statistics and honour roll. Next: report_card, class_statistics, period_statistics, honour_roll, publish.


### Local Engine: report card (2026-12-03)
`GET /grades/grades/report_card/` works offline for sequence and term cards (third term covers the whole year), with subject remark, position, class average, attendance, honour roll and promotion. Principals only; teachers are refused, students/parents wait for publishing (not offline yet). `verify_url`/`qr_code` are empty offline for now. Next: class_statistics, period_statistics, honour_roll, publish, card QR.


### Local Engine: class statistics (2026-12-03)
`GET /grades/grades/class_statistics/` works offline (per class: students, teachers, average, pass rate, completion; teachers see their classes only; default sequence is the active one with marks, else the latest with marks). Next: period_statistics, honour_roll, publish.


### Local Engine: period statistics (2026-12-03)
`GET /grades/grades/period-statistics/` works offline (sequence, term or default period; filters by class or sub-school; summary, top/bottom ten, per-class and per-sub-school figures). Next: honour_roll, publish.


### School network: automatic discovery (2026-12-03)
The school server now answers a small broadcast on UDP port 47821 (only the school name and port), and the "Join my school's computer" screen has a **Find my school's computer** button that lists the computers that answer. No dependency; works on a normal school network. Tests: engine `discovery.test.ts`, shell `discover.test.js`. Not yet: HTTPS on the LAN (traffic is plain HTTP, protected by the pairing token), mDNS names.


### Licence: Companion QR activation on the unified desktop (2026-12-03)
The engine makes the activation challenge (`POST /offline/licence/challenge/`, administrator only, valid 5 minutes; activation, renewal or device replacement) and the desktop Profile page has a **Licence** card on the school computer: status and device ID, **Show the code** (QR), then **Scan the certificate** with the webcam or paste its text; the engine verifies the signature, school and device before installing. Needs the Companion app (online phone) and the cloud's redeem endpoint, both already built. Still owner-side: store accounts and signing keys.


### Desktop assembled from the website source (2026-12-03)
The desktop app was a stale copy of the website (it lacked, for example, the French phrase list, the school-language default, pay links, the compress button and the Studio prompt panel). Now `node scripts/assemble-shell.mjs desktop` rebuilds `apps/desktop/src` from `apps/website/src`, leaving out the public marketing pages (`apps/desktop/shell.json`) and laying `apps/desktop/overlay/src` on top. The overlay holds only what is really different in the desktop: the update gate and layout, the Electron API base in `lib/api/client.ts`, the cached user in `auth-context.tsx`, the offline cards on the Profile page, the static-export wrapper for survey pages, and the desktop-only files.
- **Rule:** never edit `apps/desktop/src/...` for a file that exists in the website or in the overlay. Change the website (the desktop gets it), or change `apps/desktop/overlay/src/...`, then run the script. `node scripts/assemble-shell.mjs desktop --check` lists anything out of step.
- **Automatic:** `.github/workflows/shell-sync.yml` re-assembles and commits on every website change on main.
- **Verified:** the assembled desktop type-checks with fewer errors than before (90, down from 214, none new) and `next build` succeeds.
- **Next:** the same for `apps/mobile` (80 files differ), then drop the committed copy entirely and assemble in the installer build.

### Mobile assembled from the website source (2026-12-04)
The mobile app now follows the same model as desktop: `apps/mobile/shell.json`
lists what is excluded (public site, marketing, payments, community), 
`apps/mobile/overlay/src` holds the mobile-only and really different files, and
`scripts/assemble-shell.mjs mobile` regenerates `apps/mobile/src`. The
`shell-sync` workflow has a `sync-mobile` job that runs the Google Play
payments guard before committing. Verified: assemble --check clean, payments
check OK on source and built site, tsc equals baseline, 30/30 unit tests,
`next build` OK.

### Studio sample videos for every level (2026-12-04)
Primary (`primary-enter-marks`), university (`higher-results`) and nursery (`nursery-ratings`) sample tutorials all rendered. The university and
nursery frames were checked: the right demo account signs in and the right menu shows. The nursery page was empty ("No developmental areas"), so the
primary demo seed now creates 5 developmental areas and term-1 ratings for the nursery pupils. Studio page redesigned (tabs, search, level filters).
