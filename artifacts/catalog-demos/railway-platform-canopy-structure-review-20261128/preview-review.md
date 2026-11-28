# Railway preview review ledger (2026-11-28, platform canopy)

Scope: `railway/platform-canopy` (best next fix from the curved-track ledger of 2026-11-28) and five
railway assets that no earlier ledger lists. Each preview was opened and compared with the part list
in its source. Montage: [preview-review-six-assets.png](preview-review-six-assets.png). Source and
preview SHA-256 values are for the files before this change.

| Asset | Source / preview SHA-256 (first 12) | Preview check | Finding | Other noted limits (not fixed) |
| --- | --- | --- | --- | --- |
| `platform-canopy` | `47f2dd6d4ffc` / `516cf3295110` | Reads as two posts under a bent roof and a bar. | **Fixed this round.** The description names a "sheltered bench bay", but no bench part exists. The roof panels pitch along X, but the `ridge` runs along X across both panels, so it is not at the apex. The posts (top z 620) rise through the roof underside (about z 594). There is a gutter on one side only. `kernelcad interference`: 10 clashes (post/roof 50 888 mm³ each, roof/ridge 71 996 mm³ each, roof/gutter 26 640 mm³ each, post/brace, roof/brace). | None after the fix: `No interferences detected (25 parts, 39 comparisons)`. |
| `station-clock` | `b6c9ea773c37` / `f2b5feed41a5` | Reads as a round clock on a post; the hands read as an "X". | Geometry: both hands are boxes centred on the dial centre, so each hand points both ways. The hands and dial marks (y -65 to -55) stand 16 mm in front of the face (front y -39). The `top-cap` (z 876-914) floats 77 mm above the rim top (z 799) with no support. The face (y -39 to -5) cuts into the post (y -24 to 24). | **Best next fix in this kit.** |
| `railway-ticket-machine` | `9056063c5070` / `6654344c5ac7` | Reads as a ticket machine with a display, keypad and slot. | Geometry: the `display` is turned -8 degrees about Y, so it is skewed sideways in its own plane; a tilted display turns about X. | Box-only housing; no coin or card slot detail. |
| `station-bench` | `e003afc592cd` / `74a47021b904` | Reads as a timber bench with arms. | Geometry: the arms (z 388-422) have no front support; the three seat slats sit on top of a solid 42 mm seat box. | Weak; plausible at a distance. |
| `ticket-barrier` | `19aee8e94791` / `e22271ffceac` | Reads as a gate pedestal with a flap and a side rail. | Plausible. The `side-rail` (x -530 to 190) passes through the pedestal. | One cabinet only; a real gate line has a flap between two cabinets. |
| `timetable-board` | `1e759a54b67a` / `1ecfe9e561a2` | Reads as a freestanding board with a cap on two posts. | Plausible. The `display` uses the same enamel colour as its frame, so the preview shows no display contrast. | The display stands 1 mm in front of the panel. |

Decision: fix `platform-canopy` this round (the best next fix named in the last ledger). Next
candidate: `station-clock` (X-shaped hands, floating hands and cap), then `railway-ticket-machine`
and `station-platform` (from the curved-track ledger). Railway assets still in no ledger:
`crossing-warning-light`, `milepost`, `railway-lantern`, `luggage-stack` (4 of 40).
