# SHOWHAUS engines: stable contracts under a temporary UI

Status: **PROPOSED, not approved** (USH: new material design decisions need Ji's approval). Policy rev 6d19eb9305d9.
Machine-readable contract: `showhaus/contracts/engines.contract.yaml`.

## Rule
The temporary UI (landing panels A–E, their pop-up demos and the "use it now" flows) calls only the `/v1/*` contracts
below. Changing the visual design never touches an engine. An engine can be swapped (a local Mac run, then a RunPod
pod, then a hosted model) without changing its contract.

## Three shapes every engine uses
1. **Read**: `GET` with JSON out. Fast, cacheable, no side effects (property search, reviews, catalog).
2. **Job**: `POST /v1/jobs {kind, inputs, params}` → `{job_id}`. Poll `GET /v1/jobs/{id}` (or SSE `/events`) for
   `queued | running(progress 0–1, stage) | succeeded(outputs) | failed(error{code, message, retryable}) | cancelled`.
   `DELETE` cancels. `Idempotency-Key` header: the same key returns the same job. Every heavy capability is a job kind.
3. **Asset**: every input and output is an asset id: `POST /v1/assets` → signed upload URL, then
   `GET /v1/assets/{id}` → `{kind, mime, bytes, sha256, role: original|generated|intermediate, parent_ids, job_id,
   version, source{url, licence, fetched}}`. Outputs never overwrite. A new version points to its parent.

Every request carries a principal: a guest session (cookie issued on first call) or an account. Quotas are per
principal and per job kind. When a quota runs out, the error is `402 quota` with a `sign_in` hint. It is never a silent failure.

## Interchangeable data providers
Property, Review and Catalog read from a provider registry (`provider: {id, kind: crawl|api|feed|open_data|contributed,
terms_status: verified|unverified|restricted, attribution}`). Every row keeps `provider` and source URL. Losing one
provider removes its rows. It never disables the engine. Current providers and their terms status:
rent.com.au crawl (unverified), Homely crawl (**restricted**: its terms limit automated indexing and commercial
republication, whatever robots.txt allows), Google Places API (no key; its terms limit bulk extraction and permanent
storage of reviews), agent feeds (none yet), NSW open data (in use), SHOWHAUS contributions (none yet).
robots.txt access and attribution do not establish reuse permission. A provider marked restricted stays local and is
not served in production until Ji decides.

Review rows carry `kind: resident_statement | objective_data | inferred` and are never mixed in one list unlabelled.
No review, reviewer or rating is ever generated.

## Login per action
No login: watch videos, explore sample rooms, move existing furniture, change lighting, search properties, read
neighbourhood info, limited personal-furniture import (anonymous quota). Login or anonymous quota: expensive
generation, reel export. Login: saved projects and history. Signing in migrates the guest project, so work is never restarted.

## Three layers per landing panel
A 6-second loop, an expanded video (20–45 s default) and the working application. Every interaction in either video must be
reproducible in the public application with new user inputs.

## Engines, what exists, what is missing

| Engine | Contract (summary) | Exists today (reuse) | Missing to "work today" |
|---|---|---|---|
| Property | `GET /v1/properties/search?q=&bbox=&rent_max=…` → results with `why[]` quoting source text; `GET /v1/properties/{id}` | `/api/find` (PR #108), rent.com.au crawl, FTS5; GURAS address + hunt checks (`src/hunt.js`, `src/place.js`) | dedupe across sources (address key = GURAS form), geo/bbox query, semantic ranking (embeddings), more sources |
| Review | `GET /v1/places/{slug}/reviews?topic=` → verbatim reviews + `provenance{source,url,fetched}`; `GET /v1/places/{slug}/topics` | `/api/local` (PR #108), Homely crawl | address → suburb association for any listing; second source (Google Places API needs a key Ji creates) |
| Job | as above | nothing generic (nightly scheduled tasks only) | `sh_jobs` table + Durable Object queue; workers pull by kind (Mac, RunPod) with lease + heartbeat; retries with backoff |
| Asset storage | as above | D1 BLOBs for claim files (small only) | R2 bucket `showhaus-assets` binding; signed PUT/GET; version chain |
| Auth | `POST /v1/session` (guest), existing `/api/auth/*` (email code), `POST /v1/auth/migrate` (guest projects → account), `GET /v1/quota` | email one-time code, sessions, cookie (`src/ops/auth.js`) | guest principals, quotas, migration |
| Spatial | jobs `scene.reconstruct` (photos/video → scene: splats + proxy mesh + camera poses + floor/walls), `scene.relight` (time, lights on/off), `scene.anchor` (object, pose → occlusion-aware placement), `scene.render` (camera path → frames); `GET /v1/scenes/{id}` | Blender plan→walk bake, light bake (`showhaus/walk-pipeline/`), `spatial-world-engine` (world compiler, viewer) | photo/video → neural reconstruction with editable geometry + relighting. **This is research-grade: Gaussian splatting alone does not give relighting or occlusion-correct insertion.** Needs a pick (e.g. splats + estimated mesh proxy + baked relight passes) and a quality bar Ji accepts |
| Object | jobs `object.segment` (image + point/box → mask), `object.reconstruct` (masks → object asset with dims), `object.relations` (scene → `on_top_of`, `against_wall`…), `object.replace` (scene, object, catalog item → keeps dependents' relative pose) | browser DETR + SlimSAM + Depth Anything → 2.5D relief with size priors (`dist/showhaus/room/`) | server-side full 3D object reconstruction; relation graph; replacement that carries dependents (the "cat stays on the new sofa" beat) |
| Catalog | `GET /v1/catalog/search?q=&w=&d=&h=&category=`, `GET /v1/catalog/items/{id}` (images, dims, identifiers, source_url, model asset if any), `GET /v1/catalog/similar?object={asset}` | generic walkgen ITEMS (no real products) | real product data source (retailer feeds/affiliate programs, or crawl), 3D models per item (most retailers publish none) |
| Media | jobs `media.ingest` (upload → shots, scene detection, plan/photo/video typing), `reel.compose` (assets + style + duration + music → N variations), `media.encode` | listing kit (Playwright + ffmpeg, `scripts/showhaus-listing-kit.mjs`) | shot extraction, beat sync, style templates, music licence source |
| Verification | per contract: schema tests, golden inputs → output integrity (hashes, provenance present, no invented rows), p50/p95 latency budgets per job kind, E2E through the temporary UI | worker/hunt/arrange/find tests, click-through judges | contract test runner over `engines.contract.yaml`; perf recorder; independent verifier per USH |

## Honest gap for "everything must work on launch day"
Property, Review, Job, Assets, Auth and most of Media are standard engineering and can be live in days. Spatial
(reconstruction + relight + occlusion), Object (full reconstruction, relation-preserving replace) and Catalog (real
products with 3D models) decide whether panels A and B can be real on launch day. Each needs a technical pick and a
quality bar approved by Ji before it is built. Until then A/B cannot honestly claim those behaviours.

## Launch acceptance gate (0/12, checklist, not status)
1. All five capabilities work with new user-supplied inputs. 2. Every landing demonstration is reproducible.
3. Every CTA opens its working flow. 4. Mobile and widescreen match the approved composition. 5. Auth preserves ongoing work.
6. Neural rendering and object manipulation independently verified. 7. Reels playable and exportable.
8. Property search returns real, current listings. 9. Reviews have genuine source provenance.
10. Production-domain E2E pass. 11. Failure, cancellation and retry paths work. 12. Nothing simulated is presented as live.
Order of work: functional engines and real outputs → replaceable wireframes → polished UI and recordings → production deploy after verification.

## Decisions needed from Ji
1. Compute: Mac M1 Max (local, free, one job at a time) vs RunPod (balance ~$19) vs hosted APIs, per job kind.
2. Storage: new R2 bucket `showhaus-assets` (same Cloudflare account).
3. D1: the account is at the 10-database limit. Keep sharing `cvf-feedback-pilot`, or move SHOWHAUS to its own DB (needs one freed).
4. Spatial approach and its quality bar (above).
5. Catalog data source for real products.
6. Homely and rent.com.au data: keep it local as research input only, or seek permission or a feed before serving it in production.
