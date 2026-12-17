# Still pictures: visual and motion review (ChatGPT, temporary chat, 2026-12-18)

Summary in our words. One scene was reviewed: Avalon, "Family from the hall", desktop. The reviewer saw frames and our measurements, not the running app.

## Round 1, `motion/still/strip-1.jpg`: PIVOT
1. Blocker: a 120 ms fade may leave the picture over a moving camera. Remove it at once on movement.
2. Major: the entry curve arrives too fast. Use cubic-bezier(.4,0,.2,1).
3. Major: wall, ceiling and the light pool change colour and brightness. Match them.
4. Major, 3D scene: polygon trees, flat television, flat floor.
5. Minor: the label said Reconstructed while the picture was still fading. Suggested wording "AI visualisation".

## What changed
- The picture is gone in the frame the camera first moves, judged by the drawn camera. The 120 ms fade is left for an unmoved view.
- New entry curve. The label follows what can be seen.
- Broad light and wall colour of the picture follow the model (`stills.py grade`); texture is kept. We did not change the 3D to match the picture: the model holds the stated wall colour.
- Wording kept: "AI picture" is fixed in ACCEPTANCE-PHOTO.md P-5.

## Round 2, `motion/still/strip-2.jpg`: PASS
All picture-layer points closed. No blocker. Scoped to this scene and the evidence shown. The majors that remain belong to the 3D home scene: trees, television, upholstery, floor, fence.
