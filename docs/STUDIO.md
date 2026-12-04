# EduIgnite Studio: the tutorial-video engine

The Studio produces tutorial videos by driving the **real EduIgnite web app** inside an **isolated demo copy**, with a natural
free voice, burned-in captions, generated music and sound effects, and transitions. The Studio tab, API and scheduler
(branch `claude/studio-app`) call exactly one function:

```python
from studio_engine import run_job
result = run_job(spec, workdir, progress)   # progress(percent: int, message: str)
# spec   = {"job_id", "kind": "tutorial", "topic_slug", "level": "secondary", "language": "en"|"fr", "formats": ["laptop","phone"]}
# result = {"files": {"laptop", "phone", "thumbnail", "captions"}, "duration_seconds": int, "study_notes": "study_notes.json"}
#          (all paths relative to workdir; only the formats asked for are present)
```

Errors are `studio_engine.errors.StudioError` (the message is meant for the Studio tab; `.stage` says where it failed).

## Pipeline

| % | Stage | What happens |
|---|---|---|
| 1-25 | **Study** | Reads the topic's frontend pages and backend serializers (labels, required fields, validation messages), resets the demo data, then walks **every step** in the demo app in a fast dry run (no recording). Writes `study_notes.json`. If any step fails the job stops with `StudyFailed` naming the step; nothing is recorded. |
| 25 | **Script** | Narration from the study notes (English or French). Written templates work with no key. If `GEMINI_API_KEY` or `GROQ_API_KEY` is in the environment an LLM may polish the wording; every line is validated and falls back to the template. Hard maximum 20 minutes of narration. |
| 27-40 | **Voice** | Piper (local neural TTS). English `en_US-lessac-high`, French `fr_FR-siwis-medium` (override with `STUDIO_VOICE_EN/FR`). Models are cached outside git in `STUDIO_MODELS_DIR`. Sentence timing is exact; word timing inside a sentence is estimated from word length. |
| 41-78 | **Record** | Chromium (Playwright) replays the validated flow once per format. The demo is reset before every take. Each action waits for the narration sentence that describes it. Visible highlighted cursor with eased motion, click ripples, human typing speed, smooth scrolling. Laptop: 1536x864 CSS viewport captured at 1.5x (2304x1296). Phone: 390x844 viewport, touch emulation, 2.5x. Frames come from the compositor at full resolution; waiting time (page loads) is cut. |
| 79-97 | **Edit** | ffmpeg: zoom-in on the active element (eased camera), phone device frame on a 1080x1920 canvas, intro / chapter / outro cards (EduIgnite name only), cross-fades, chapter lower-thirds, burned-in captions with word highlight plus `.srt`, voice chain (high-pass, EQ, compression, limiter), music ducked under the voice by sidechain compression, click / whoosh / chime effects, two-pass loudness to -16 LUFS, H.264 + AAC, yuv420p, faststart. |
| 97-100 | **Thumbnail, cleanup** | A frame with the title. The scratch folder is deleted (also on failure). |

## Safety guards

1. **Never touches production.** The recorder only talks to the demo stack: `studio_engine/guard.py` intercepts *every* browser request (pages, XHR, images, fonts, websockets). A request to any host outside `STUDIO_DEMO_FRONTEND_URL` / `STUDIO_DEMO_API_URL` is blocked and the whole job aborts with `GuardViolation`. `eduignite.online` and `*.eduignite.online` can never be allow-listed (the guard refuses to start). Unit-tested in `studio_engine/tests/test_guard.py`.
2. **Demo backend has no credentials.** `apps/studio_demo/settings.py` forces the console email backend and blanks email, WhatsApp, SMS, payment (Fapshi), AI-provider, Firebase, AWS and Sentry settings, points the translation service at a dead port, uses in-process cache/channels and runs tasks inline. The `demo-backend` container has **no `env_file`**.
3. **Demo network is closed.** `demo-db`, `demo-backend`, `demo-frontend` sit on a compose network with `internal: true` (no route to the internet) and are reachable only from `studio-worker`.
4. **Demo commands refuse to run in production.** `seed_demo_school` and `reset_demo` need `ENVIRONMENT=demo` (or `DEMO_MODE=1`) and also refuse a database host containing `eduignite.online`. Tested in `apps/studio_demo/tests/test_demo_guard.py`.
5. **What the worker can see.** `studio-worker` is the only container on both the demo network and the live network (it needs the live Redis queue `studio` and the live database for job rows, so it has the live `.env`). Chromium inside it never receives credentials and is held by the guard to the demo hosts.

## Night window and resource limits (live server: 4 vCPU / 8 GB)

* The scheduler of the Studio app decides *when* (the night window) and runs one job at a time. `infra/studio/start.sh` brings the stack up at the start of the window and refuses (exit 2) if free disk < 8 GB, available memory < 3.5 GB or load > 3. `infra/studio/stop.sh` takes it all down at the end, so by day the studio uses **no memory**.
* `studio-worker`: `cpus: 2`, `mem_limit: 3g`, no swap, `pids_limit`, `nice -n 19` + `ionice -c 3`; the engine also lowers its own priority and runs every ffmpeg through `nice -n 19` with 2 threads. Celery `--concurrency 1`, queue `studio` only.
* Demo containers: db 0.5 CPU / 384 MB, backend 1 CPU / 768 MB, frontend 1 CPU / 768 MB.
* The engine checks free disk before starting (`STUDIO_MIN_FREE_GB`, default 8) and works in `workdir/_scratch`, which is wiped after every job, successful or not.

## Disk

About 1 GB per 15-20 minute video at 1080p (CRF 22; screen recordings are mostly still, so real videos are usually much smaller). Two videos per tutorial (laptop + phone). Output lives in `/opt/eduignite/studio`; `infra/studio/reset.sh` deletes entries older than **7 days**. Peak scratch use during a job is a few GB of JPEG frames and intermediate files.

## Running it

```bash
# on the server, from backend/ (or use the manual GitHub workflow "Studio server")
bash ../infra/studio/install.sh   # build images, cache voices (starts nothing)
bash ../infra/studio/start.sh     # start inside the night window
bash ../infra/studio/reset.sh     # reset demo data, prune old outputs
bash ../infra/studio/stop.sh      # end of window
```

The manual workflow `.github/workflows/studio-server.yml` (`workflow_dispatch`, stages install / start / stop / reset / status) does the same over SSH with `NEW_VPS_HOST`, `NEW_VPS_USER`, `NEW_VPS_SSH_KEY`. It prints only short status lines.

Environment of the engine: `STUDIO_DEMO_FRONTEND_URL`, `STUDIO_DEMO_API_URL`, `STUDIO_RESET_CMD`, `STUDIO_MODELS_DIR`, `STUDIO_MIN_FREE_GB`, `STUDIO_CHROMIUM_PATH` (optional), `STUDIO_VOICE_EN`, `STUDIO_VOICE_FR`, optional `GEMINI_API_KEY` / `GROQ_API_KEY`.

## Demo data

`python manage.py seed_demo_school` (idempotent) creates the fake school "Lycee Bilingue de Mvog-Ada" (Cameroon-style names, English and French sections), seven classes, eight subjects with coefficients, teachers, eight students with marks, a fee-less bilingual setup and one account per role with the shared demo password (founder `DEMO-FOUNDER`, administrator `DEMO-ADMIN`, teacher `DEMO-TEACHER`, bursar `DEMO-BURSAR`, librarian `DEMO-LIBRARIAN`, student `DEMO-STUDENT`, parent `DEMO-PARENT`).
`python manage.py reset_demo` drops the demo schema, migrates, reseeds and saves a snapshot database `<name>_tpl`; `reset_demo --fast` restores that snapshot in about 3 seconds (the engine runs it before the study dry run and before every take).

## Adding a new tutorial flow

1. Create `studio_engine/topics/<your_topic>.py` with a `TOPIC` (see `topics/base.py` and `topics/secondary_setup_school.py`): chapters, and steps made of operations (`goto`, `click`, `type`, `choose`, `check`, `check_all`, `set_number`, `scroll_to`, `expect`, `capture`, `login`, `hold`, `clear_session`). Every step has English and French narration, a "why", and study notes (field meanings, validation, pitfalls, result).
2. List the frontend pages and serializers in `sources`; the study stage reads them.
3. Register the slug in `studio_engine/topics/__init__.py`.
4. Make sure the demo data has what the flow needs (`apps/studio_demo/management/commands/seed_demo_school.py`).
5. Run `run_job` locally against a demo stack. The dry run tells you the exact step that fails. Selectors are written to work in both languages (`css:` is the most stable; text alternatives such as `Add|Ajouter`).

## Tutorials for every activity (the catalog)

Besides the hand-written tutorials (school setup, teacher marks, principal report cards), every other page of the platform has a
generated tutorial: `backend/studio_engine/topics/activities.py` holds `CATALOG`, one entry per activity (who uses it, which page,
what it is for, three or four things to point at, in English and French, and the words people use to ask for it). `build()` turns an
entry into an ordinary `Topic` (sign in as that role, open the page, walk down it), so recording, narration and compression are the
same engine. To add an activity, add one entry and a data migration that seeds it (copy `0010_seed_higher_education.py`: it updates every
catalog entry, so it is safe to repeat).

Each kind of school is recorded in its own demo school, because the menu differs: the secondary school (`DEMO-ADMIN`, `DEMO-TEACHER`...),
the primary and nursery school (`DEMO-P-*`, `apps/studio_demo/primary.py`) and the university (`DEMO-H-*`, `apps/studio_demo/higher.py`).
`seed_demo_school` creates all three; a failure in the second or third never stops the first.

A free-text request is matched to activities by `brief.match_activities`: naming a primary school, nursery or university words chooses that
school kind, otherwise the secondary school is used; a phrase beats a single word; several activities queue one video each per language.
The hand-started workflow stage `request-samples` queues three English samples (primary marks, higher results, nursery ratings).

## Tests

```bash
cd backend
PYTHONPATH=. pytest -c studio_engine/pytest.ini studio_engine/tests          # engine unit tests (no Django)
python manage.py test apps.studio_demo                                      # demo-mode refusal
```

## Known limits

* The French UI of EduIgnite is a runtime text translation and is only partly complete: the principal's screens are largely French, the public request form and the platform (founder) screens are a mix of French and English. The French video shows the app exactly as it is.
* Piper voices are good but not human; word highlighting inside a sentence is estimated.
* The "Fees" setup step needs the Fees app switched on for the school (App Store), so the tutorial mentions it instead of showing it.

## Describing a video in your own words (the brief)

In the Studio tab, "Describe the video you want" takes free text (English or French), plus optional language and length.
`apps/studio/brief.py` reads it with rules (kind, languages, formats, length, the areas to cover and the ones to leave out;
an optional language model only adds hints when `GEMINI_API_KEY` or `GROQ_API_KEY` is set) and returns a plan that is shown
before anything is queued: chapters with their estimated seconds, steps that run hidden because later chapters depend on them,
warnings, and anything the Studio cannot record yet (it never pretends). Confirming creates one job per language with the plan
stored on `VideoJob.brief`; the engine reads `chapters` from the spec (`pipeline.select_chapters`): chapters after the last
requested one are never run, earlier ones the flow needs run hidden (their time is cut like any dead time) and are not narrated.
Length is honoured by choosing areas, never by talking faster. Commercials keep their fixed 55 to 85 seconds.

Endpoints: `GET brief/sample/`, `POST brief/preview/` (queues nothing), `POST brief/`. Server checks: stages `brief-check`, `mail-check`.
