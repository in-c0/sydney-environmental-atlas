# SHOWHAUS launch bar (2026-12-12)

Ji, 2026-12-12 (verbatim): "지금까지는 결과물이 계속 프로토타입 혹은 그보다 못한 슬롭에 지나지 않았어. 앞으로는 지금 바로 출시가능한, AAA 스튜디오급 퀄리티까지 만들어가는걸 목표로 잡고 실제로 매출을 내며 프로젝트를 진행하는걸 너에게 맡겨도 될까?" → picked SHOWHAUS ("SHOWHAUS로 가").

Rules accepted with that pick: nothing goes public until a blind side-by-side against 5 real top references is judged by someone other than the builder as indistinguishable or better; payments + analytics + deploy from the start; done = first real payment; one product at a time.

## The product being judged
The agent-facing **property promo reel** (issue #112, Ji 2026-12-11): an agent arrives from a cold email, sees reels that look like the best Sydney property films, gives an address + authorised photos, gets a reel. It is the scoped exception to the GOLDEN freeze that Ji proposed on 2026-12-11. Nothing else in SHOWHAUS is in scope until the first payment.

## The 5 references (the bar)
The five "finished property promos" already chosen for #112 (`docs/showhaus/promo-reel-references.md`). All are filmed by real crews, so matching them from listing photos is the hard target, on purpose.

| # | Reference | What it sets |
|---|---|---|
| R1 | Mikolaj Kantor / Resonate Media — Orlando | foreground-edge reveal timed to a music cue; a change about every 1.5 s |
| R2 | Rodrigu Edgar / Studio 910 — Quick | material close-ups that belong to this house (stone basin, ribbed timber) |
| R3 | The Drone Guy Media — Menangle Park | detail ↔ sunset aerial contrast that places the home |
| R4 | Lucid Horizon — Upper Brookville | aerial that explains the grounds, interior framing that follows joinery |
| R5 | Videoestate — Cabramatta West duplex | blue-hour exterior, warm interiors against a cool sky (a Sydney duplex: the everyday listing case) |

Market floor (must clearly beat, not the bar): ReelView (photos → reel, A$249 incl GST, launched Sep 2026, Elite Agent) and the photo-to-video tools agents already know (AutoReel, PropertyVideos.ai, CloudPano). Our reel must win ≥ 70% of blind pairs against their published samples.

Pixels: Instagram and YouTube refuse this cloud workspace. R1 and Leo's breakdown were already analysed on Ji's Mac (`~/Downloads/showhaus-reels`, reanimate contact sheets). The remaining four are captured on Ji's PC or Mac as authorised review copies (never republished), each with a shot table: shot length, move, lens, grade, type, cut-to-beat offset.

## Rubric (pass/fail per line, no summed score)
Each line is scored 1–5 against anchors taken from R1–R5. A candidate passes a line when it scores ≥ the median of the five references on that line. Any line below = fail.

1. **Hook** — the first 1.0 s alone makes a scroller stop (subject, motion and contrast in frame 1).
2. **Camera intent** — one designed move per shot with a subject and a reveal; no aimless drift.
3. **Motion integrity** — zero visible AI artefacts: warping, melting edges, flicker, stretching, geometry drift, torn thin structures. One artefact anywhere = automatic fail.
4. **Architectural truth** — every room, window, material and view exists in the real home; nothing invented.
5. **Light and grade** — a deliberate look that holds across shots (R5: warm interior vs cool exterior).
6. **Edit to sound** — cuts and slow points sit on the beat/phrase grid (measured offset ≤ 1 frame), and at least one cue shapes a camera move, not only a cut.
7. **Type and graphics** — original layout and lettering for this film; no template card, no default system or stock font (Ji's no-generic-assets rule).
8. **Sound** — a cleared, licensed track (Ji 2026-12-06: licensed, not generated), mixed to -14 LUFS, with transitions that land.
9. **Information** — an agent can read address, beds/baths/car and the call to action on a phone at arm's length.
10. **Pace and hold** — changes every ~1–2 s, yet the hero space is held long enough to read.

## Judges and protocol
- **Acceptance judge: Ji**, blind. GOLDEN.md (2026-12-02): every machine judge so far passed work Ji rejected (CVF panel AUC 0.529, anti-slop judge 44%), so no machine judge has approval power. She gets one page of randomised pairs (reference clip vs our clip, same length, logos and agency names blurred, loudness matched, order shuffled, no labels) and answers "which was shot by a professional crew?" plus one line of why. **Pass = she picks ours in ≥ 40% of pairs (near chance) over ≥ 10 pairs, and no rubric line fails.** Every answer is logged verbatim in CVF `ops/incubate/reactions.jsonl`.
- **Advisory judges** (no gating power until calibrated): ChatGPT through the cvf-gpt-box runner (other provider) and a fresh Claude subagent with no project context, same pairs, same question. Calibration: they get gating power only after agreeing with Ji on ≥ 85% of ≥ 20 held-out items she has already judged.
- The builder agent never scores its own reel.

## Done
First real payment for a reel, recorded by the Stripe webhook (`/hooks/stripe`) and visible in `/api/ops/summary`.

## Owner scope update — 2026-12-17 (supersedes the earlier reel-only freeze)

Owner's latest instruction (verbatim):
> 아 뭐 이정도면 잘뽑힌거니까 이제 됬어 그건
> 명시적으로 변경해줘

Decision: the owner considers the current reel sufficiently developed for the present purpose and explicitly lifts the restriction that blocks all other SHOWHAUS work until the first reel payment or sample acceptance. Resume work on the complete SHOWHAUS product and its five landing experiences A–E, including the real interactive UI, expanded demonstrations, shared spatial property experience, and landing-page integration. The reel remains reusable work, not a prerequisite blocking A/B/D/E.

The 2026-12-02 Golden Property Experience quality and truth standards remain the product direction: Discover, Studio, Showcase; one real property end-to-end, measured spatial accuracy, honest photoreal versus interactive modes, genuine furniture/product assets, and a usable agent listing. The five A–E panels are entry points to these experiences, not five disconnected mockups. The existing engine contracts are still PROPOSED until separately approved.

This change lifts the *scope freeze only*. It does not certify the reel as independently verified, approve publication or payments, waive reference/quality checks, permit invented capabilities, or authorize outbound outreach. Implementations and tests may proceed; external side effects retain their applicable authorisation rules. The earlier reel-first launch bar remains relevant to any future reel-specific public commercial claim, but no longer controls the sequencing of all SHOWHAUS development.
