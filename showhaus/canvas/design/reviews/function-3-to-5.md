# Rounds 3 to 5: function, state and truth (independent agent). Condensed.

| Round | Build | Verdict | Findings and answer |
|---|---|---|---|
| 3 | 291b078 | PASS, with gates G09 G13 G15 failing on minors | gap wording named the wrong source; filters hid some they applied; blank scene after two failures; two homes could load onto one canvas; map credit links 12 px high; unsent suburb stayed. All fixed |
| 4 | 845f5a2 | PIVOT | all six fixed. New MAJOR: after a link, Try again put the link back over newer edits (one Undo recovered them). Fixed in a1084b5 |
| 5 | a1084b5 | PASS | no new finding. G02 G07 G14 G15 re-run and PASS; G13 carried from round 4. 84 random link, switch, context-loss and retry actions gave no bad state |

Not covered by this reviewer: physical phone, the 3D code failing through a pasted link in an open tab.
