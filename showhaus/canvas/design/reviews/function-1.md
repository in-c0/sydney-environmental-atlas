# Independent function, state and truth review 1 (separate agent, 2026-12-17, build 1d4dd46, USH 6d19eb9305d9)

Abridged; severities and gate lines are the reviewer's. Every item was reproduced in real Chrome unless marked.

| # | severity | finding |
|---|---|---|
| 1 | BLOCKER | After a home switch, one suburb's public records show under another suburb's name; the same for listing results and their query |
| 2 | MAJOR | Delete or undo during a furniture drag throws and leaves every inspector dead for the visit |
| 3 | MAJOR | Recovery after a lost WebGL context drops unsaved work while saying it is safe |
| 4 | MAJOR | No leave-page warning for unsaved work in the home that was switched away from; its undo history is gone |
| 5 | MAJOR | GPU memory is never released on a home switch (106 MB to 2,078 MB over 20 switches) |
| 6 | MAJOR | A second share link opened in the same tab does nothing |
| 7 | MAJOR | Built-ins say their size comes from the plan; the plan file says it is estimated |
| 8 | MAJOR | Typed text is wiped by a drag, or when a slow search returns |
| 9 | MAJOR | "Use the current view" from above stores the hidden indoor view |
| 10 | MAJOR | A nearest-centre guess is shown as the suburb |
| 11 | MINOR | Lifting one of two fingers and moving the other throws |
| 12 | MINOR | "Height" from above is camera distance, with 15 decimals |
| 13 | MINOR | Undo while drawing an area drops all corners and undoes an unseen edit |
| 14 | MINOR | Save status is untrue for a link, with storage blocked, and after a cancelled drag |
| 15 | MINOR | Two tabs overwrite each other without notice |
| 16 | MINOR | Search ignores place words and does not say so; the count ignores the drawn area |
| 17 | MINOR | Link values such as `constructor` are accepted; a link can say "Measured by you" to its recipient |
| 18 | MINOR | Redo works during playback; scrub resets from above; duplicate shot names; only one of two homes at a point can be tapped |

Held up: no script injection, hostile and huge links, rapid mode clicks, late responses, early stop of a recording, blocked storage.
Gate lines: G01 PASS; G02, G04, G05, G07, G13, G14, G15 FAIL; G03, G06, G08, G09 UNVERIFIED. VERDICT: PIVOT.
