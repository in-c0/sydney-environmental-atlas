# Littoral: the Spatial Canvas design system

Chosen 2026-12-17 from a ChatGPT temporary-chat concept pass (three directions, one pushback round). It merges Stillhouse
(restraint), Survey (provenance) and Aperture (Explore to Cinema keeps the exact camera pose).

**Approval status.** Owner-approved: the Spatial Canvas contract in issue #116 (rails, gizmo, top-right actions, glass, modes).
Owner-approved 2026-12-18: the values below, as merged in 68a9a98. Asked to approve the proposed values as they are, the owner answered "2. Ok".
Not covered: later changes to these values, a new home scene, film rendering, later releases, and the still pictures in ../ACCEPTANCE-PHOTO.md.

**Thesis.** The controls are fittings inside the home. The home is bright and detailed; the controls are one quiet smoked glass.

## Tokens
| Token | Value | Note |
|---|---|---|
| glass | `rgba(32,39,36,.82)`, blur 24px, saturate 1.15 | one tone on every scene, so controls never change identity |
| glass, reduced transparency / more contrast | `#202724` opaque | |
| hairline | `rgba(255,255,255,.18)` | |
| text / secondary | `#F5F7F4` / `#C3CDC6` | concept said `#B9C4BD` at .90 glass; lifted because glass is .82 |
| selection | `#A9D5BA` eucalyptus | never the only cue: tile, 2×20 edge and filled icon too |
| selected mode | `#F5F7F4` surface with `#101412` text | the one light surface in the shell |
| inactive rail icon | 80 percent | the active tool leads |
| selected piece | 1.5 px outline on a 4 px dark casing at rest; full box at 2.75 px while moving | outer contour of the piece's box |
| focus | 2px `#FFFFFF` ring with a 2px `#101412` outer ring | visible on cream and on black |
| measured / reconstructed / imagined | `#B4DFC5` solid square / `#D0D8DE` outlined / `#E4D8B8` dashed | always with the word |
| radius | rail 10, panel 12, control 7 | |
| type | Public Sans (SIL OFL): 14/20 500 controls, 12/16 secondary, 20/26 600 panel titles; tabular numerals | |
| rail | 48 wide, 44×44 targets, 2 gap, inset 16 + safe area | |
| panel | 328 wide | range 300–360 from the owner |

## Motion
| Move | Duration | Easing | Why |
|---|---|---|---|
| press | 80 ms | `.2,.8,.4,1` | acknowledges at once |
| rail swap | 90 ms | linear; new 10 to 70, old 30 to 90 | never blank; top edge fixed, bottom edge follows |
| panel in | 240 ms | `.16,1,.3,1` | arrives and settles |
| panel out | 160 ms | `.3,0,.7,1` | content gone by 100 ms |
| camera | 400 to 900 ms by distance; 800 ms to and from above | `.45,.05,.25,1` | long enough to keep your bearings |
| ceiling, light model | 200 ms | fade | the view from above keeps the stored light |
| home to city | 200 ms | through a plain smoked surface, swap at 97 ms | no double exposure; the controls stay |

Reduced motion: every duration is 0 and the camera cuts.

## Layout
| | ≥ 64em wide | 700–999 | phone portrait | phone landscape (height < 480) |
|---|---|---|---|---|
| mode switch | five names, L16 T16 | menu, L16 T16 | menu, bottom centre, B16 | menu, L16 T16 |
| evidence label | L16 T72 | L16 T72 | L16 T72 | beside the mode switch |
| rails | top edge fixed near the middle | same | upper middle, above the sheet | same |
| panel | beside the rail that opened it | same | bottom sheet | beside the rail |
| gizmo | 88, L16 B16 | 88 | 48 | 48 |

Deviation from the concept: on phones it put the rails at B160, where a sheet would cover them. They sit higher so both rails
stay visible and usable while a sheet is open.

Text sizes are in rem, so the browser's text size is respected. The five names become a menu in em for the same reason.

## Do
- Put the evidence word next to the number it describes.
- Say what is unavailable and why, in the place where the person looked for it.
- Keep the camera still when the mode changes.

## Do not
- No glow, gradient, nested card, sparkle icon or serif headline.
- No tool that looks usable and is not. A disabled tool opens its reason.
- No baked-light image over a layout it no longer matches.

## Concept art
`concepts/hero.png` (desktop frame) and `concepts/sheet-storyboard.png` (components, manipulation storyboard). Generated images:
art direction only, never evidence that the product works.
