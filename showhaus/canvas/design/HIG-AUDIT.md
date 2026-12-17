# HIG audit of the running shell

Order: accessibility, layout, typography, colour, motion. **No Apple design skill is installed on this machine**, so this audit
follows Apple's published Human Interface Guidelines from general knowledge plus three independent reviews (`reviews/`).
It is not an Apple review. Web app in Chrome: no VoiceOver, Safari or device session was run.

| Area | What | Why | Fix |
|---|---|---|---|
| Accessibility | Sliders had no name; focus was dropped after Remove and on mode keys | Screen reader and keyboard users lost their place | Names on every slider; focus moves to the panel title or the scene |
| Accessibility | Moving a piece by key was silent | No feedback without sight | Speaks direction and remaining gap |
| Accessibility | Tool names existed only on hover | Touch has no hover | Names show for 4 s the first time each mode opens; a setting keeps them on |
| Accessibility | Play covered the mode names at larger browser text | Wrong control got the tap | Mode names become a menu before they can meet |
| Accessibility | Forced colours lost the selected state | Selection relied on colour | Outline in system highlight |
| Layout | Rail buttons shifted when the number of tools changed | Muscle memory | Rails hang from a fixed top edge |
| Layout | Messages and map credits covered panels on small windows | Blocked controls | Messages keep clear; credits fold to a 44 px button |
| Layout | 320x568: an open sheet shows little content | Both rails stay visible by contract | Open. Needs an owner decision on rails in very small portrait windows |
| Typography | Sizes were fixed in px | Ignored the reader's text size | rem and em |
| Typography | Furniture size was seven equal rows | Nothing led | Size in one row, tightest gap only |
| Colour | Selected mode was too quiet | Biggest state in the app | Light surface, dark text |
| Colour | Selection outline failed on cream furniture | Contrast | Dark casing |
| Motion | Home to city showed both at once | Double exposure | Plain surface between them |
| Motion | Rising above changed the light at once | Looked like another scene | Ceiling lifts off; stored light stays |
| Motion | Rail went blank between modes | Instrument vanished | Overlap, 90 ms |

Open by choice: no sheet grabber or detents (a grabber that cannot be dragged would be false); markers are not clustered.
