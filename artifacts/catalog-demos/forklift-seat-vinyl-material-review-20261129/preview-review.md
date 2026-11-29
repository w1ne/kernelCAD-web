# Five-preview semantic and material ledger — 29 November 2026

| Rendered asset | Preview read | Material review |
| --- | --- | --- |
| `industrial-plant/belt-conveyor` | The raised belt, transverse rollers, drive end and support stations read as a belt conveyor. | Rubber belt, gray rollers and frame, and amber safety lips are coherent. No material change. |
| `industrial-plant/centrifugal-pump` | The volute casing, vertical discharge, axial suction, motor and skid read as an end-suction process pump. | Blue casing, green motor, gray metal and amber base are distinct. No material change. |
| `industrial-plant/diesel-generator-set` | The louvered radiator, acoustic enclosure, service panel, skid and exhaust read as a packaged generator. | Enclosure, radiator core and steel use separate plausible colors. No material change. |
| `industrial-plant/forklift-truck` | The counterweight, two axle pairs, overhead guard, two-stage mast and L-shaped forks read as a counterbalance forklift. | Before: seat cushion and back used the same rubber control as the tyres and floor plate. The seat now uses a dedicated vinyl upholstery control; tyres and floor stay rubber, while the LPG bottle and wheel rims retain their silver metal finish. |
| `industrial-plant/industrial-transformer` | The tank, cooling fins, bushings, terminals and base read as a distribution transformer. | Tank paint, steel, porcelain and copper are visually distinct. No material change. |

The sample PNGs are the checked-in previews opened for this review. The public
forklift detail page and preview both returned HTTP 200 before the edit; the live
preview SHA matched the checked-in baseline. Open issue and PR searches found no
active target among these five assets. The only correction selected was the
forklift seat material assignment.

The current mechanical catalog gate reports 2,396/2,402 passing (99.75%; six
thin assets across three kits). Industrial Plant reports 59/60 (98.33%); its
one outlier is `roller-conveyor-line`, outside this five-preview selection. The
edited forklift passes the gate.

Contact sheet: [`preview-review-five-assets.png`](preview-review-five-assets.png).
The before and after forklift source and renders are retained in `before/` and
`after/`.
