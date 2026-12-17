# Rounds 3 to 7: Apple HIG and accessibility (independent agent). Condensed.

| Round | Build | Verdict | Findings and answer |
|---|---|---|---|
| 3 | 291b078 | PASS | no blocker or major, 5 minors |
| 4 | 845f5a2 | PIVOT | MAJOR: the folded map credits button ran 6 px off screen at four sizes. Fixed in afa9a81, with five minors |
| 5 | afa9a81 | PIVOT | MAJOR: an invisible wrapper took taps meant for panel buttons on phones. Fixed in 4b15fde |
| 6 | 4b15fde | PIVOT | MAJOR: at 844x390 the 3D button and compass stayed hidden after a left panel closed. Fixed in 07f89ac |
| 7 | 07f89ac | PASS | full sweep at six sizes, 2,232 comparisons, no difference. G03 G04 G05 G08 G09 G10 G11 G12 PASS. One new MINOR: mode menu stays open after a tablet turns to landscape |

The three majors were older than the round that found them. Each now has a check in the browser gate that fails on the build before the fix.
Not tested by this reviewer: real screen reader, physical touch, Safari, Firefox.
Still open: large-text minors at 844x390 and 320x568, little sheet content at 320x568.
