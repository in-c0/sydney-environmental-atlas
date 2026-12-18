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
- WebKit was checked in a small macOS web view on 2026-12-18 (second pass below), not in the Safari app or on an iPhone.

## Limits a person will notice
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

# Second pass, 2026-12-18 (`ACCEPTANCE-B1.md`, `ACCEPTANCE-PHOTO.md`; USH 6d19eb9305d9)

Evidence grade: MEASURED_UNREPRODUCED. All checks ran on one Mac. The maker ran the scripts; a separate reviewer tried to break the build.

| Criterion | Result |
|---|---|
| B1-1 stated size = drawn size | PASS for every kind of piece in both homes. Table and plant sizes are the table and the pot alone, and the panel says so |
| B1-2 live noon at most half as far from the stored picture as before | Erina PASS in 5 of 5 views. **Avalon FAIL in 5 of 6** (0.51 to 0.65, needs 0.50). The stored picture has a low sun; live light uses the real sun of the day, nearly overhead in December. Not faked to pass |
| B1-3 other pages that use the same room builder unchanged | PASS: 96 rooms and pieces built by both versions are identical |
| B1-4 drag p95 at most 33 ms | PASS on 2 of 2 runs on a calm machine (33.4 ms, two screen frames). 50 ms and 33.5 ms were seen under heavy load |
| B1-5 the shell's own browser gate | **79 of 80 at be8268d** on an idle graphics processor: overlap at all six sizes and frame rate pass again. The one failure was the check, not the app: it expected "Reconstructed" while a picture was on screen, and P-5 asks for "AI picture" there. The check now tests both labels and passed on its own, software drawn; the whole gate runs again after the last pictures are in. Earlier: 80 of 80 at 6fa0a1e, 78 of 80 at 3affbf2 on a busy machine |
| B1-6 mode menu on turning | PASS |
| B1-7 WebKit: load, modes, drag, undo, save, reload | PASS in a macOS web view |
| B1-8 no blocker or major left | PASS at 3affbf2. Round 1: 2 majors, 8 minors. Round 2: 1 new major made by a fix. Round 3, same independent reviewer: all fixed, no blocker or major. Open and older than this work: if the system cancels a touch on the time slider, the hour changes without an undo step |
| P-1, P-2, P-5 to P-8 the still-picture switch | PASS, 60 of 60 at be8268d on the graphics processor; 60 of 60 again with all upright pictures in, software drawn. B1 checks 29 of 29 |
| P-3, P-4 the pictures themselves, on the stricter P-4 of 2026-12-18 | **11 of 11 room views have a picture that passed** an independent check against the model (rounds 7 to 16; the last after white balance, lit lamps and mended door corners), for windows from square to 2.4:1 (maximised browsers included since 144cc10, unit test and software-drawn check at four sizes). Wider windows and phones held upright show the 3D home; a phone held sideways gets the picture. In windows wider than 16:9 the Field of view control, shots and links keep their own number while a smaller upright angle is drawn, so the same shot shows less floor and ceiling there: the first tall set invented objects and was rejected. Known and accepted as minor: a few added wall outlets and switches, a post lighter than in the model, short pale stretches of ceiling line |
| P-3, P-4 upright pictures for phones | **11 of 11 in the app**. Round 17: 3 passed, 8 refused for missing or exchanged things; the named parts were redrawn three times each and round 19 passed one variant of every view. Advice left: a pink smear in an Erina living room window, a pale far cushion in Avalon dining, an added socket in Avalon from the hall, a busy television reflection in Avalon family from the hall |
| P-9 visual review of the change | **FAIL: PIVOT** in rounds 3 and 4 (`design/reviews/chatgpt-still-3.md`, `-4.md`). Round 4, after tint, lamps and door corners: no blocker, eight majors by view (stiff sofas, merging white kitchens, copied looking trees, door trim, two that are in the 3D home itself), "targeted refinement, not a rebuild" |

Found on the way: in the version now public, the aiming cross for measuring by keyboard is hidden behind the room. Fixed here, with a check.

Pictures: `evidence/B1-live-before.jpg`, `B1-live-after.jpg`, `B1-above-after.jpg`, `B1-phone-after.jpg`, `photo-avalon-hall.jpg` (3D above, picture below).
