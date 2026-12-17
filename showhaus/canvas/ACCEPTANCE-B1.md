# Stage B1 (Furnish, live light): frozen acceptance criteria

Frozen 2026-12-17, before implementation. USH policy rev 6d19eb9305d9. Follows the shell gate in `ACCEPTANCE.md`.
Scope: in live light, the home shows the same pieces as its stored picture. INHERIT: shapes, sizes and colours come from
`showhaus/walk-pipeline/walkgen.py`, the builder of the stored picture. No new design is introduced.
Each line is PASS, FAIL or UNVERIFIED. Lines may not be weakened after freezing.

| ID | Criterion |
|---|---|
| B1-1 | The size the app states for a plan piece equals the size drawn in the stored picture, within 2 cm, measured from the stored mesh |
| B1-2 | From every room view of both homes, live light at noon differs from the stored picture by at most half of what `main` (68a9a98) differed, as mean absolute colour difference after an 8 px blur |
| B1-3 | The arrange and room pages, which share the room builder, draw exactly as before |
| B1-4 | Dragging a piece stays at or above 30 fps (p95 frame at most 33 ms) at 1440x900; adding and removing pieces does not leak geometry |
| B1-5 | Every shell gate check still passes |
| B1-6 | A mode menu left open closes when the window turns to a layout without it, and focus stays on the mode switch |
| B1-7 | The canvas loads, switches all modes, drags, saves and restores in WebKit (Safari's engine) with no uncaught error |
| B1-8 | Independent reviewers who did not build it leave no unresolved blocker or major finding |
