# Railway preview review ledger (2026-11-28, curved track)

Scope: `railway/curved-track` (best next fix from the turnout-track ledger of 2026-11-28) and five
railway assets that no earlier ledger lists. Each preview was opened and compared with the part list
in its source. Montage: [preview-review-six-assets.png](preview-review-six-assets.png). Source and
preview SHA-256 values are for the files before this change.

| Asset | Source / preview SHA-256 (first 12) | Preview check | Finding | Other noted limits (not fixed) |
| --- | --- | --- | --- | --- |
| `curved-track` | `29b3fc5caa18` / `393d2f826fdf` | Reads as two wide grey rings on a ballast ring; no sleepers are visible. | **Fixed this round.** Every `sleeper-N` is a 340 x 40 mm box whose 340 mm side is tangent to the ring (`sleeper-1` at (0, -625) runs along X). The 12 sleepers form a 12-sided chain under the rails, along them, not across them; `sleeper-1` reaches no closer than 628 mm to the centre, so it does not reach the inner rail (540-590 mm). The rails are 50 mm wide flat rings at a 120 mm gauge. | `mechanism.interpenetration` badge in `render inspect` before; none after. |
| `diesel-locomotive` | `e38b8a38ee5d` / `34e16aa1bc0e` | Reads as a hood-unit diesel with a cab, handrails, two bogies and yellow steps. | Plausible. No defect found in the preview. | Not checked against a drawing. |
| `electric-locomotive` | `a6b34aa64104` / `3f7ac17ecf15` | Reads as a box-cab electric with two pantographs, grilles and two bogies. | Plausible. No defect found in the preview. | Not checked against a drawing. |
| `steam-locomotive` | `2122b22543ae` / `292c5309254c` | Reads as a tender steam locomotive with boiler bands, dome, chimney and spoked driving wheels. | Plausible. No defect found in the preview. | Not checked against a drawing. |
| `station-platform` | `bef6853e9bd3` / `2f84a9f6ba24` | Reads as a concrete slab with a yellow line and two low slabs at its foot. | Geometry: the `tactile-strip` (z 273-283) floats 43 mm above the `edge` coping (top z 230) and 93 mm above the platform deck (z 180). The two "access steps" (`step-left`, `step-right`, 50 mm high) stand at ground level on the track side of the edge (y -390), where passengers must not step down, and do not reach the 180 mm deck. | Edge coping hangs 80 mm past the platform face with nothing under it. |
| `platform-canopy` | `47f2dd6d4ffc` / `516cf3295110` | Reads as two posts under a bent roof and a bar. | Geometry and label: the description names a "sheltered bench bay" but no bench part exists. The roof panels pitch along X, but the `ridge` runs along X across both panels, so it is not at the apex. The posts (top z 620) rise through the roof underside near x +-550 (about z 594). The gutter is on one side only. | **Best next fix in this kit.** |

Decision: fix `curved-track` this round (the defect named as best next fix: sleepers that do not
cross the rails). Next candidate: `platform-canopy` (missing bench, ridge, posts through the roof),
then `station-platform`. Railway assets still in no ledger: `station-bench`, `station-clock`,
`ticket-barrier`, `railway-ticket-machine`, `timetable-board`, `crossing-warning-light`, `milepost`,
`railway-lantern`, `luggage-stack` (9 of 40).
