# Round 2: design and accessibility (independent agent, build 8f18dce)

Verdict PIVOT on one MAJOR. G03 G08 G09 G10 G11 G12 PASS at default text size. Every first-round MAJOR fixed. Condensed.

| New finding | Severity | Answer |
|---|---|---|
| Play covers the mode switch when browser text is enlarged | MAJOR | fixed: the menu replaces the row at 64em; checked with Chrome's own setting at 20, 24 and 32 px |
| Messages become a narrow column at 512x384 | MINOR | fixed: they sit beside the evidence label |
| Credits button overlaps the compass at 512x384 | MINOR | fixed |
| Evidence label and mode menu do not grow with text | MINOR | fixed |
| Property disclaimer below the fold at 1440x900 | MINOR | fixed: it now comes before the facts |
| First-use names touch at 320x568 | MINOR | smaller names there; to be re-measured |
| Credits button has the map library's focus ring | MINOR | fixed |
| Little sheet content at 320x568 | MINOR | open, a limit of the fixed rails and gizmo |

Not tested by this reviewer: real screen reader, physical touch, Safari, Firefox.
