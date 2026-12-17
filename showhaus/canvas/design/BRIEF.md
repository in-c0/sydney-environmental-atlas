# Spatial Canvas brief (Stage 0)

Source: in-c0/sydney-environmental-atlas#116. USH policy rev 6d19eb9305d9.
Owner decision (verbatim): "공통 Spatial Canvas의 좌우 툴바를 상황에 따라 표시하는 방식으로 확정하고 구체화해줘."
Stage 0 gate: brief derived from the issue and GOLDEN.md; the owner asked for minimal involvement, so it proceeds under the assumptions below.

- What: one shell around one home, used by five modes: A Explore, B Furnish, C Cinema, D Discover, E Neighbourhood.
- Who: a Sydney renter, buyer or agent, on a laptop or one-handed on a phone.
- One feeling: **poised** (the home is the subject, the tools wait).
- Approved direction: Apple-HIG-informed glass. This is an explicit owner choice and overrides the "no glassmorphism by default" rule.
- World: real existing scenes only. The Avalon home (published Buildtec plan, baked light) and the live Sydney map.
- Stack: static ES modules in `dist/`, three.js already in the repo, MapLibre as on the homepage. No build step, no paid API.

## Assumptions
- Avalon's layout follows a published plan. Heights, finishes and furniture are estimated. It is a home design with no address, so it is never pinned on the map.
- The shell is a new page (`dist/showhaus/canvas/`), not linked from the live site in this PR.
- Unmerged branch `showhaus-review-fixes` owns `landing/`, `find.js` and the collectors. This work does not edit them.
