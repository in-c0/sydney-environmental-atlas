# SHOWHAUS — Golden Property Experience (restart, 2026-12-02)

Owner decision, 2026-12-02. Until the Golden Property Experience is accepted by Ji,
**all other SHOWHAUS work is frozen**: no new features, no bulk listings/walks/kits,
no nightly issue builds, no outreach. Live bug fixes that stop the site breaking are
the only exception. Data and infrastructure already built (collectors, Worker routes,
D1 tables, claim/Pro/Stripe, walk pipeline) are kept as reusable parts, not deleted.

## Why
SHOWHAUS so far is a set of tech demos on one domain, not one product. Every judge
passed it (UI judge 88/88, 63/63) while Ji rejected all of it as slop; the CVF panel
separates real winners from slop at AUC 0.529 and the anti-slop judge picks right 44%
of the time. A judge with unproven discrimination gets no approval power.

## What
One real home, end to end, at a quality an agent would send to a buyer as is:
1. cinematic film at architectural-film level (target: The Local Project)
2. a measured, dimension-accurate 3D space
3. free real-time exploration (target: Matterport-level spatial feel)
4. remove existing furniture, place real products (real product models only)
5. switch between photoreal renders and interactive editing
6. a listing page the agent hands to the client unchanged

Three experiences, features re-hung under them:
- **Discover** — film-grade property discovery
- **Studio** — make the space yours (furnish/edit) with photoreal output
- **Showcase** — the spatial experience + the agent's listing page

Map/environment data HUD (decided earlier on 2026-12-02 as the landing) is **demoted**
to an information layer inside the property page. My Hunt, LiDAR/Android scan and agent
tools support the three experiences; they are not entry points.

## How (production protocol for this restart)
1. **Golden journey first, as frames.** One 90-second journey (agent sends link → buyer
   opens → film → walks in → swaps the sofa → saves) is storyboarded frame by frame and
   paired 1:1 with real reference cuts before any code.
2. **Foundation = proven tools, not Claude-written renderers.** Hero film and stills are
   offline Blender Cycles renders; the web presents baked results. Interactive editing
   runs on baked lighting / 3DGS of the real home; "photoreal ↔ edit" is a crossfade
   between baked and interactive, stated honestly.
3. **No generic assets** — fonts, sounds, 3D models, logos, furniture.
4. **Ji is the only acceptance judge for now.** She sees one reference-vs-candidate A/B
   per checkpoint (~5 checkpoints), never a full-site review. Every verdict is stored in
   `showhaus/golden/verdicts/` (accepted / rejected + reason) as calibration data for a
   future judge.
5. **Reject the method, not just the output.** A checkpoint failed twice with the same
   approach replaces the approach (asset source, renderer, pipeline), not more polish.
6. Gates are pass/fail, not summed scores. Any FAIL or UNVERIFIED blocks "done";
   preview deploys continue.

## Open
- Which home: not chosen yet (asked 2026-12-02).

## Owner scope update — 2026-12-17 (supersedes the earlier reel-only freeze)

Owner's latest instruction (verbatim):
> 아 뭐 이정도면 잘뽑힌거니까 이제 됬어 그건
> 명시적으로 변경해줘

Decision: the owner considers the current reel sufficiently developed for the present purpose and explicitly lifts the restriction that blocks all other SHOWHAUS work until the first reel payment or sample acceptance. Resume work on the complete SHOWHAUS product and its five landing experiences A–E, including the real interactive UI, expanded demonstrations, shared spatial property experience, and landing-page integration. The reel remains reusable work, not a prerequisite blocking A/B/D/E.

The 2026-12-02 Golden Property Experience quality and truth standards remain the product direction: Discover, Studio, Showcase; one real property end-to-end, measured spatial accuracy, honest photoreal versus interactive modes, genuine furniture/product assets, and a usable agent listing. The five A–E panels are entry points to these experiences, not five disconnected mockups. The existing engine contracts are still PROPOSED until separately approved.

This change lifts the *scope freeze only*. It does not certify the reel as independently verified, approve publication or payments, waive reference/quality checks, permit invented capabilities, or authorize outbound outreach. Implementations and tests may proceed; external side effects retain their applicable authorisation rules. The earlier reel-first launch bar remains relevant to any future reel-specific public commercial claim, but no longer controls the sequencing of all SHOWHAUS development.
