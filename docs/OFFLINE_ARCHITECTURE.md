# EduIgnite offline architecture

One product, one UI, two ways to run it. This document is the plan the offline work follows; update it as decisions change.

## 1. The problem this solves

Today there are five front ends. The website is the only real UI (about 155k lines). The desktop and mobile apps are hand-synced
copies of it (501 of 528 and 431 of 505 files identical), so every feature is written three times. The offline desktop app is a
separate small app with its own copy of the business rules, and it has already drifted from the cloud (its README documents a
grading formula and an annual average that are assumptions). The Companion is a fifth app.

## 2. Decisions

1. **One UI codebase.** `apps/website` is the only UI. Desktop and mobile become thin shells over its build (phase 4).
2. **Two engines behind one contract.** The UI talks to a services layer (`apps/website/src/lib/api/services/*`). The only thing that
   differs between modes is the transport under it:
   - Cloud mode: HTTP to the Django API.
   - Offline mode: the **Local Engine**, which answers the same API contract from an encrypted SQLite database on the school's computer.
3. **Modules decide what works offline.** Every module in the registry declares `offline_edition` (yes, planned, no) and
   `offline_tolerant` (keeps working in the online apps when the connection drops). Offline mode shows "needs internet" for modules
   marked no, instead of hiding them.
4. **One entitlement system.** The signed offline certificate carries the licensed module keys, the same keys the cloud uses.
   "Offline" is a deployment mode, not a different product.
5. **The Companion stays, narrowed** to the device and licence bridge: activation and renewal by QR, update packages, backup upload,
   optional sync. Chat, surveys and announcements belong in the main mobile app.
6. **Many computers.** The Local Engine can serve other computers and phones on the school's network with no internet at all
   (school server mode). One shared computer is the minimum, not the limit.
7. **Parity is tested, not hoped for.** Test vectors generated from the cloud (grading, ranking, fee balances, promotion, matricule
   format) run against the Local Engine in CI. A divergence fails the build.

Rejected: embedding the Django backend in the desktop app (Postgres-only features, Celery, Redis, Channels across 45 apps and a much
larger installer for old school laptops). Keep it as a fallback only if parity bugs become the main pain.

## 3. Scope by level

Secondary and primary first (the registry modules marked `yes`): schools, users, students, relationships, attendance, grades, fees
(cash and bank recording; mobile money needs internet), announcements. Next: exams, assignments, library, staff remarks. Then nursery and
higher education. Online-only for good: chat, community, live classes, AI, orders, the app store, platform administration.

## 4. Operating modes

| | Cloud | Completely offline |
|---|---|---|
| Data lives | on the cloud server | encrypted on the school computer (SQLCipher) |
| Sign-in | cloud account (matricule + password) | local accounts (same roles) |
| Licence | server-side | signed certificate, activated by QR through the Companion |
| Other devices | any, over the internet | any on the school network (server mode) |
| Update | automatic | update package through the Companion or USB |
| Move to the other mode | offline to cloud: the import wizard | cloud to offline: not supported at first |

The mode is chosen once at first run and shown in Settings. It is never flipped silently.

## 5. Online apps keep working without a connection

The web, desktop and mobile apps already cache reads in IndexedDB and queue writes in an outbox that replays with idempotency keys
(`apps/website/src/lib/offline.ts`). The work on top of it:
- an **offline pack** per role, fetched in the background after sign-in, so the first offline day is not empty;
- persistent storage requested so the browser does not evict the cache;
- a sign-in that survives a long offline spell and is re-checked when the connection returns;
- clear status in the interface: what is saved on this device, what is waiting to be sent, what needs internet;
- the same rule everywhere: queued work is never thrown away, and money-moving requests (mobile money collection, AI, sign-in) are
  never queued.

## 6. Phases

1. **Foundations (done in this step):** module registry declares offline support. This document.
2. **Online apps offline:** the offline pack, storage, session, status UI, in website, desktop and mobile.
3. **Local Engine:** runtime API base switch in the UI client, then the engine for the first modules, with parity tests.
4. **Server mode and setup:** other computers on the network, pairing, the unified first-run wizard, the Companion bridge.
5. **Consolidation:** desktop and mobile build from `apps/website`; retire the copies and the standalone offline UI.

## 7. Rules that do not change

- Queued work is never deleted. A refused request is kept and shown to a person.
- A repeat of a request never records the same work twice (idempotency key from the first attempt).
- Anything that moves money live, or needs a live server to mean anything, is never queued.
- A different person signing in on the same device is never served the previous account's data.
- Offline data is encrypted at rest in the offline edition, and the key is bound to the device.
- Nothing about the cloud changes for a school that does not choose offline mode.
