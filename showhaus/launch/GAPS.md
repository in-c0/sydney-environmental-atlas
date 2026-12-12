# SHOWHAUS gaps against the launch bar (2026-12-12)

Measured against `BAR.md`. Ordered by what blocks the first paid reel. "Owner" = who can close it.

Stage (CVF `golden.mjs stage incubation/showhaus`): `●레퍼런스 ○골든경험 ○기반검증 ○구현 ○독립검증 ○Ji승인 ■확장`. Below Ji승인 only ONE sample reel is built; the rest of this list is the not-building list until she accepts it.

## Blocks the sample reel
| # | Gap | Evidence | Close it by | Owner |
|---|---|---|---|---|
| G1 | Generator ceiling: single-photo depth parallax gives ~10–15% camera travel, no doorway or room-to-room moves | Exp 1 reel01 r3 (Mac) | Exp 3/4 bake-off on the PC (A depth, B splat, C Wan2.2-5B, D Cycles) in spatial-world-engine `bench/exp3`; if none passes rubric line 3, a larger model (Wan2.2 A14B on RunPod, or a commercial model) — paid, needs Ji's yes | PC session; Ji for spend |
| G2 | No cleared music | Ji 2026-12-06: licensed track, not generated; reel01 r3 uses Leo's audio (internal only) | Pick a track from a licence library with a per-reel or subscription licence that allows client delivery; buying it needs Ji's yes | Ji (purchase) |
| G3 | Generic typography | reel01 end card = plain Helvetica; breaks the no-generic-assets rule and rubric line 7 | Original lettering/layout system for SHOWHAUS end cards and supers, drawn for the film, not a font default | Build |
| G4 | No reference pixels captured for R2–R5 | Instagram/YouTube refuse this cloud workspace (proxy 403) | Capture review copies on Ji's PC or Mac, shot tables per reference | PC/Mac session |
| G5 | No property with rights we can publish as a showcase | Solar Umbrella House photos are CC BY-SA (attribution, share-alike) | Use it for the sample with credit; first real agent listing replaces it | Build |
| G6 | Judges uncalibrated | GOLDEN.md: machine judges passed what Ji rejected | Ji blind pairs per BAR.md; advisory judges logged beside her | Ji + build |

## Blocks selling (not built until Ji accepts the sample)
| # | Gap | Evidence | Close it by |
|---|---|---|---|
| G7 | Panel C "Property Reel Studio" is `not_ready`; every landing panel's media is `null` | `dist/showhaus/landing/panels.json` | Real reels into Panel C once a sample passes |
| G8 | Payment link sells the old Studio pilot (A$2,500) not reels | `STUDIO_PAYMENT_LINK` var | One reel price set from the synthetic panel + market floor (ReelView A$249), Stripe link created with `scripts/showhaus-stripe-setup.mjs` (key on Ji's PC per INFRA.md) |
| G9 | Stripe webhook secret and Pro links not created | `/api/ops/summary` fields `webhook_secret`, `pro_links`; webhook returns 503 | Same script with `--apply --put-secret` |
| G10 | Quota race and no address contract | `src/v1/principal.js` spend() reads then increments; `src/v1/jobs.js` reel.compose takes no address | Atomic reservation in D1; address + authorised-photo contract on reel.compose |
| G11 | No sending path to agents | `MAIL_SENDING` off; cold email needs Ji's yes per send | Drafts only, Ji approves sends |
| G12 | Funnel events not checked end to end | PostHog project 518101 `sh_*` events; replay off since #113 | Verify `sh_signup → sh_upgrade_open → payment` on a preview with a test-mode payment |
