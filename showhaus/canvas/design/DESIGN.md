# Littoral: the Spatial Canvas design system

Chosen 2026-12-17 from a ChatGPT temporary-chat concept pass (three directions, one pushback round). It merges Stillhouse
(restraint), Survey (provenance) and Aperture (Explore to Cinema keeps the exact camera pose).

**Approval status.** Owner-approved: the Spatial Canvas contract in issue #116 (rails, gizmo, top-right actions, glass, modes).
PROPOSED, not owner-approved: every value below. Agents chose them under "minimise owner involvement".

**Thesis.** The controls are fittings inside the home. The home is bright and detailed; the controls are one quiet smoked glass.

## Tokens
| Token | Value | Note |
|---|---|---|
| glass | `rgba(32,39,36,.82)`, blur 24px, saturate 1.15 | one tone on every scene, so controls never change identity |
| glass, reduced transparency / more contrast | `#202724` opaque | |
| hairline | `rgba(255,255,255,.18)` | |
| text / secondary | `#F5F7F4` / `#C3CDC6` | concept said `#B9C4BD` at .90 glass; lifted because glass is .82 |
| selection | `#A9D5BA` eucalyptus | never the only cue: tile, 2×20 edge and filled icon too |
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
| rail swap | 140 ms | `.3,0,.2,1` | contents change, the anchor does not |
| panel in | 240 ms | `.16,1,.3,1` | arrives and settles |
| panel out | 160 ms | `.4,0,1,1` | clears the work first |
| camera | 560 ms | `.45,.05,.25,1` | long enough to keep your bearings |
| mode change | 200 ms | `.22,.8,.36,1` | the world crossfades, the controls stay |

Reduced motion: every duration is 0 and the camera cuts.

## Layout
| | ≥ 1000 wide | 700–999 | phone portrait | phone landscape (height < 480) |
|---|---|---|---|---|
| mode switch | five names, L16 T16 | menu, L16 T16 | menu, bottom centre, B16 | menu, L16 T16 |
| evidence label | L16 T72 | L16 T72 | L16 T72 | beside the mode switch |
| rails | vertically centred | vertically centred | upper middle, above the sheet | vertically centred |
| panel | beside the rail that opened it | same | bottom sheet | beside the rail |
| gizmo | 88, L16 B16 | 88 | 48 | 48 |

Deviation from the concept: on phones it put the rails at B160, where a sheet would cover them. They sit higher so both rails
stay visible and usable while a sheet is open.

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
