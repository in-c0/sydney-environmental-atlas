# Independent design and accessibility review 1 (separate agent, 2026-12-17, build 1d4dd46, USH 6d19eb9305d9)

Abridged; severities and gate lines are the reviewer's. Chrome only, six sizes, five modes, plus 200% zoom.

| area | finding | severity |
|---|---|---|
| Accessibility | Sliders have no accessible name (`output` takes the label) | MAJOR |
| Accessibility | Focus falls to the body after Remove | MAJOR |
| Accessibility | Focus falls to the body when 4 or 5 is pressed on the home canvas | MAJOR |
| Accessibility | Moving a piece by keyboard says nothing on success | MAJOR |
| Accessibility | Selected piece is barely visible in the light room | MAJOR |
| Layout | Toasts cover open panels at 844x390 | MAJOR |
| Layout | Toasts cover map credits at four sizes, and the 3D button at 320x568 | MAJOR |
| Layout | Right map panels cover the credits at 844x390 | MAJOR |
| Layout | Map error recovery is covered by an open panel on small screens | MAJOR |
| Layout | Play covers the evidence label at 200% zoom of 1024x768 | MAJOR |
| Layout | Map attribution button is 24x24, frozen line says 44x44 | MAJOR |
| Accessibility | Panel radio groups ignore arrows; gizmo slider ignores Home and End and does not say pitch; no visible icon names on touch; forced colours lose the selected marks | MINOR |
| Layout | Sheet shows 114 px of content at 320x568; rail buttons shift; close button jumps between tabs | MINOR |
| Type | Sizes in px ignore the browser text setting | MINOR |
| Colour | Open panel and active tool use the same mark | MINOR |

Passes noted: glass contrast (lowest text 5.29:1), reduced motion, no page errors, no horizontal scroll.
Gate lines: G03 PASS, G08 FAIL, G09 FAIL, G10 FAIL, G11 PASS, G12 PASS. VERDICT: PIVOT.
Not tested: real screen reader, physical touch device, Safari, Firefox.
