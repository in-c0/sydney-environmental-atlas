# Still pictures in the Spatial Canvas: frozen acceptance (2026-12-18)

Owner, 2026-12-18: "Why arent they neural rendered already?" Source rule: GOLDEN.md item 5.
Frozen before implementation. It may be made stricter, not weaker. USH policy 6d19eb9305d9.

A still picture is a local neural render of the stored picture at one exact camera. It is true for that camera only.

- **P-1 When.** It shows only in Explore, in a room view, at rest, with the camera at that view's own pose, with the
  home's own furniture, floor and stored light, and no measuring tool. Any other state shows the 3D home.
- **P-2 Never over an edit.** After furniture, floor, hour, lamps or light change, no still picture shows, also after
  reload, undo, share link or home change, until the state is the stored one again.
- **P-3 Alignment.** The picture's crop follows the window's shape. Where the window sees more than the picture holds,
  the 3D home stays. Main edges (walls, openings, benches, sofas, tables) sit within 1.5 % of the picture width of the model's.
- **P-4 No invented contents.** No added, missing or exchanged furniture, opening or appliance against the stored
  picture, checked by a reviewer who did not make it. A picture that fails is not shipped.
  Made stricter 2026-12-18 on the reviewer's advice: posts and roofs of the home count as openings do; no garden showing through a wall;
  no seam, rectangle, broken line or ghost object that a person sees at full size.
- **P-5 Named for what it is.** While it shows, the status on screen says it is an AI picture with the Imagined mark, and Evidence says how it was made.
  It can be turned off, and that choice is kept.
- **P-6 Motion.** The 3D home is on screen within one frame of any movement starting to show, with the picture gone within 200 ms.
  Reduced motion gets a straight cut.
- **P-7 Input.** It takes no pointer or keyboard input; looking, walking, tapping and selecting work as before.
- **P-8 Failure.** A missing or broken picture leaves the 3D home with no error on screen. The first 3D picture does not wait for it.
- **P-9 Review.** Visual review (ChatGPT, frames of the change) and independent function review leave no blocker or major.
