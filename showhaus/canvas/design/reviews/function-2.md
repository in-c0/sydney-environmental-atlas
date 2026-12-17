# Round 2: function, state and truth (independent agent, build 8f18dce)

Verdict PIVOT. Of the 18 first-round findings 16 fixed, 2 partly. Condensed from the report.

| New finding | Severity | Answer |
|---|---|---|
| N1 a pasted link shows the last suburb's records under the new name | BLOCKER | fixed, check "a pasted link brings its own records and map view" |
| N2 an open map ignores the view of a link or another home, then overwrites it | MAJOR | fixed, checks above and "each home keeps its own map view and marks" |
| N3 listing dots and place marks from the wrong context | MINOR | fixed, check "homes for rent leave the map with Discover" |
| N4 an edit made while the next home loads is lost | MINOR | fixed, check "an edit made while the next home loads is kept" |
| N5 two-tab warning bypassed by a home switch | MINOR | fixed, check "the two-tab warning survives a home switch" |
| N6 a pasted link hides a lost graphics context | MINOR | fixed, check "a pasted link after the graphics stop draws the home again" |
| N7 no way back when the next home fails | MINOR | fixed, check "if the next home fails there is a way back" |
| N8 a refused suburb is erased | MINOR | fixed, check "a refused suburb stays in the field" |

Each of these checks fails on 8f18dce and passes now. Gates judged: G01 G02 G04 G05 PASS; G07 G13 G15 FAIL; others UNVERIFIED by this reviewer.
