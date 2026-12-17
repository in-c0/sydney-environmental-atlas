# Shell gate: frozen acceptance criteria (frozen 2026-12-17, before implementation)

Each line is PASS, FAIL or UNVERIFIED. Any FAIL or UNVERIFIED keeps the gate closed. Lines may not be weakened after freezing.

| ID | Criterion |
|---|---|
| G01 | One shell component renders A–E; modes are configuration, not copies |
| G02 | Switching A→B→C→D→E→A keeps project id, scene id, version, selection, furniture edits and indoor camera |
| G03 | Left rail, right rail, bottom-left gizmo and top-right actions keep fixed anchors in every mode; contents change with mode and selection |
| G04 | Rail states work: idle, tool active, object selected, manipulating, playback |
| G05 | Panel collapses during manipulation and returns with the same tab, scroll and focus; playback hides rails and returns to the same camera and selection |
| G06 | The gizmo shows the real camera or object orientation and can change it |
| G07 | Save persists and survives reload; Share reproduces the view in a clean browser; Undo reverses real edits; anything without a backend is disabled with a stated reason |
| G08 | Every function is reachable by keyboard with visible focus; mode, tool, selection and state changes are exposed to assistive technology |
| G09 | Touch works with no hover dependency; targets are at least 44×44 CSS px |
| G10 | No overlap, clipping or horizontal scroll at 1440×900, 1024×768, 768×1024, 390×844, 844×390 and 320×568 |
| G11 | Text contrast ≥ 4.5:1 and icon contrast ≥ 3:1 measured over the lightest and darkest real scene behind the glass |
| G12 | prefers-reduced-motion, prefers-reduced-transparency and prefers-contrast are honoured |
| G13 | Measured / Reconstructed / Imagined status is shown and true for each scene and value; no unavailable data, video or CAD is presented as real |
| G14 | Interaction stays at or above 30 fps at 1440×900 on the M1 Max; no uncaught errors in the full journey |
| G15 | Loading, empty, offline and WebGL-unavailable states are real and recoverable |
| G16 | Independent reviewers who did not build it inspect the running UI and leave no unresolved blocker or major finding |
