# Round 2: independent visual and motion review (ChatGPT, temporary chat, High effort)

Build 8f18dce. Evidence sent: three single 1440x900 screens at about 89 percent, phones at 390x844, strips at
20 ms (panels, rail, home to city) and 40 to 100 ms (view from above). Condensed from the reply, not verbatim.

| Part | Round 1 | Round 2 |
|---|---|---|
| VISUAL | PIVOT | PIVOT |
| PANEL OPEN | PASS | PASS, freeze |
| PANEL CLOSE | PIVOT | PASS, freeze |
| RAIL CHANGE | PIVOT | PIVOT, one local correction |
| HOME TO CITY | PIVOT | PASS, freeze |
| CAMERA ABOVE | PIVOT | PASS, freeze |
| SCENE (outside the shell) | not separate | PIVOT, blocks a premium film |

Overall shell gate in this review: FAIL, targeted iteration required. No owner decision requested.

## Visual, MAJOR
1. All floating surfaces have the same weight; quieten inactive rails, stronger hierarchy inside the inspector.
2. The furniture inspector reads like CAD: group dimensions in three columns, show the nearest clearance, others on demand.
3. The selection box cuts across the object; thin silhouette at rest, box only while transforming.
4. Discover: roads, labels and markers compete; lower secondary contrast by about 25 percent, 16 to 20 px markers with a selected state.
5. Discover: results are not linked to the map; focus and highlight on selection, and a separate "Fit results".
6. "sunny" is silently read as "morning sun"; show it as an interpretation, and separate evidence from inference.
7. Clearance between an imagined piece and reconstructed walls does not state its own provenance.

Minor: six first-use names at once on phones; sheet looks like a floating panel (grabber, detents); map credits wide on phones; too many dividers.

## Rail change, MAJOR
At about 60 ms both icon sets are nearly invisible. Keep one set at 60 percent or more throughout, or replace within 80 to 100 ms.
Minor: animate only the bottom edge when the number of tools changes.

## Scene
BLOCKER for a premium film: primitive vegetation, flat exterior, simple furniture and materials, uniform light.
Acceptable for an internal functional demo. Belongs to the scene pipeline, not the shell.

Not established by this review: frame pacing, interruption, accessibility, whether provenance is correct.

## Answer
| Finding | Answer |
|---|---|
| 1 weight | inactive rail icons at 80 percent |
| 2 inspector | size in one row, tightest gap only; all four gaps are in Dimensions. Arrow buttons stay: they are the way to move a piece without dragging |
| 3 outline | outer contour of the piece's box, 1.5 px, at rest; full box only while moving |
| 4 Discover | street names only from zoom 14.5, quieter road labels and buildings, larger selected marker |
| 5 results and map | "Show all on map"; choosing a result already flew to it and marks it |
| 6 "sunny" | shown as "sun or natural light", which is what the search matches, with a line saying nothing was measured |
| 7 provenance | a line under the gaps names the imagined size and reconstructed walls |
| Rail change | 90 ms: new in 10 to 70, old out 30 to 90; only the bottom edge moves |
Not done: sheet grabber and detents, because a grabber that cannot be dragged would be false. Scene quality is outside the shell.
