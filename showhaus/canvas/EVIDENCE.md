# Shell gate evidence

USH policy rev 6d19eb9305d9. Criteria: `ACCEPTANCE.md`, unchanged since the first commit. Two kinds of proof: the browser gate
(`scripts/showhaus-canvas.browser.mjs`, real Chrome on a local worker, 80 of 80 pass on 07f89ac; unit tests 14 of 14) and three reviewers who
did not build it (`design/reviews/`). Agents reviewed for agents: this is not the owner's acceptance.

| ID | Result | Proof |
|---|---|---|
| G01 | PASS | gate; function review |
| G02 | PASS | gate; function review round 5, every field compared over two full cycles |
| G03 | PASS | gate; accessibility review round 7, over 2,200 before-and-after comparisons with no difference |
| G04 | PASS | gate; both agents |
| G05 | PASS | gate; both agents |
| G06 | PASS | gate; function review round 3 |
| G07 | PASS | gate; function review round 5 |
| G08 | PASS in Chrome's accessibility tree | gate; accessibility review. No real screen reader was run |
| G09 | PASS in emulated touch | gate; both agents. No physical phone was used |
| G10 | PASS | gate at all six sizes; accessibility review |
| G11 | PASS | lowest text 5.21:1, lowest icon 5.35:1 (gate); accessibility review round 7 |
| G12 | PASS | gate; accessibility review |
| G13 | PASS | gate; function review round 4 |
| G14 | PASS | 60 fps mean, p95 16.7 ms, no uncaught errors |
| G15 | PASS | gate; function review round 5 |
| G16 | PASS for blockers and majors | function review round 5 on a1084b5, accessibility review round 7 on 07f89ac, visual and motion review round 3 on 291b078 (pictures only). Later changes were CSS fixes, the search note, credits and the link fix; the visual reviewer did not see them |

## Not verified
- Safari, Firefox, iOS, Android, a physical phone, a real screen reader.
- The USH canonical verifier: it expects fixed pixel rectangles and an id on every element, which does not fit a responsive 3D app. Not run.
- The design values in `design/DESIGN.md` are PROPOSED. The owner approved the contract in issue #116, not these numbers.

## Limits a person will notice
- Open minor: with the mode menu open on a tablet, turning it to landscape leaves the menu up. One tap or Escape clears it.
- Moving furniture switches the room to simpler live light, because the stored light is only true for the original layout (`evidence/B-drag.jpg`).
- The home is a low-detail reconstruction. The visual reviewer says it blocks a premium film.
- 320x568: an open sheet shows little content. With 200 percent browser text, a few controls touch on phone-sized windows.
- Residents and Ask are switched off with the reason shown: there is no licensed source or service behind them.
- Search covers collected listings only and does not read suburb names. Terms of the listing source are unverified, so screens with real listings are not in this public repository.

## Other test suites
Existing SHOWHAUS suites give the same results as on untouched `main`: `showhaus-ops` has 1 failure and `showhaus-walkgen` 2 (numpy is missing here). They were failing before.

## A to E readiness
| Mode | Works on the shell now | Missing before a demo film |
|---|---|---|
| A Explore | walk, rooms, measure, light by hour, view from above, two homes | better home scene |
| B Furnish | add, move, turn, recolour, resize, own sizes, gaps, undo | real products with sources; stored-quality light after a move |
| C Cinema | shots, moves, timeline, play, records a real WebM in the browser | better home scene; film quality render |
| D Discover | real search, map, area, reasons quoted from listings | 3D scene for a listing; source terms checked |
| E Neighbourhood | official rent, crime, school zone, zoning and canopy records | licensed resident source, or a film without it |

No mode is ready for a premium film. All five can be shown as a working internal demo. Films also need preproduction and owner approval.

## Pictures
`evidence/`: real captures of the running app at 2x, and frame strips of the main movements.
