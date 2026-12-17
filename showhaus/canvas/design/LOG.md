# Design log
Stage: shell values approved by the owner (stage 7 done for 68a9a98). Still pictures: stage 3, waiting for the first render, then stage 4 review
Direction: Littoral (chosen 2026-12-17 in a ChatGPT temporary chat, after one pushback on a cream, bronze and serif first answer)
Approval: the high-level contract is the owner's (issue #116). The owner approved the DESIGN.md values as merged in 68a9a98 on 2026-12-18.
USH policy revision: 6d19eb9305d9

## Components
| component | build | review # | verdict | notes |
|---|---|---|---|---|
| shell, rails, panels | 07f89ac | 3 visual, 5 function, 7 accessibility | PASS | 2 visual pivots used |
| panel in/out | 291b078 | 2 | PASS | motion |
| rail swap | 291b078 | 3 | PASS | 2 pivots used |
| home to city, camera above | ef90e52 | 2 | PASS | motion |
| home scene for a premium film | - | 3 | FAIL | low-detail model, not part of the shell |

## Open questions (ASK OWNER)
- None for the shell.

## Session history
- 2026-12-17 Brief, concept, concept art, DESIGN.md, frozen acceptance criteria, first running build, browser gate.
- 2026-12-17 Review rounds 1 to 7, all blockers and majors fixed, 80 browser checks. Evidence in ../EVIDENCE.md.
- 2026-12-18 Owner's answers, given in the session that built the shell and read there in the original: "1. Ok / 2. Ok / 3. No". The questions: (1) keep the public page or revert PR 117, (2) approve the proposed values, (3) delete the ChatGPT chat "Spatial Canvas UI Concept". Taken as: the page stays (the answer to an either/or question, so this is a reading, and the owner was told it), the values are approved, the chat stays. The source terms of the mode D listings are still unverified.
- 2026-12-18 Owner: "Why arent they neural rendered already?" Still-picture layer built against ../ACCEPTANCE-PHOTO.md; no picture made or reviewed yet.
- 2026-12-18 Independent function and accessibility review of 2ccd5a1: no blocker, 2 majors (homes kept by the earlier version opened as changed; an open Evidence panel did not follow the picture), 8 minors. All fixed; regression checks added. Gate on a37b71c: 80 of 80, same as the version it replaces. A re-review of the fixes is still to do.
- 2026-12-18 Still pictures, round 1 (seed 11, 9 wide views): the maker rejected 4 (window drawn as a door, invented television, art drawn as a window). An independent checker then failed or advised against all 5 others (patio roof gone, clear glass drawn frosted, outdoor table of another kind, art drawn as a television, fridge unreadable). None shipped. Most faults follow words in the prompt; round 2 names only what each view holds, two seeds a view.
- 2026-12-18 Re-review of 6fa0a1e: most findings fixed, 1 new major made by a fix (the time slider fell out of the hand when a picture went), and focus, stretch, retry and chosen-size faults. All fixed, each with a check. Third review of 3affbf2 by the same independent reviewer: no blocker or major.
- 2026-12-18 Round 2 pictures (seeds 12 and 13): the independent checker passed 1 of 7 (Avalon, From the hall to Family) and it is in the app. The others fail on small far things; those parts are now drawn again from enlarged crops (`stills.py detail`, `join`).
- 2026-12-18 ChatGPT review of the change: PIVOT, then PASS for that scene (`reviews/chatgpt-still-1-2.md`). Next visual gain by its account: better trees, television and floor in the 3D home.
