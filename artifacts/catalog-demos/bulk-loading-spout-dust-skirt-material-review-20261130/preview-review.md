# Five-preview semantic and material ledger — 30 November 2026

| Rendered asset | Preview read | Material review |
| --- | --- | --- |
| `industrial-plant/air-compressor` | The horizontal receiver, saddles, belt drive, finned pump heads, pressure gauge and skid read as a packaged reciprocating compressor. | Receiver steel, cast-iron pump, motor paint and black rubber are distinct and plausible. No correction. |
| `industrial-plant/axial-flow-fan` | The faceted shroud, five-blade impeller, front guard rim and service base read as an axial fan. | Structural steel and yellow guard/base paint separate the rotating and guarded parts. No correction. |
| `industrial-plant/belt-conveyor` | The rubber belt, carrying and return rollers, stringers, support stations and end drive read as a belt conveyor. | Belt rubber, roller steel, frame steel and yellow guide lips are distinct. No correction. |
| `industrial-plant/cyclone-separator` | The barrel, conical hopper, tangential inlet, top outlet and support legs read as a cyclone separator. | Painted body steel and the single amber flange band are coherent. No correction. |
| `industrial-plant/bulk-loading-spout` | The overhead beam, posts, fixed chute, telescoping tube and outlet cuff read as a loading spout. Before, the outlet cuff was a solid yellow cylinder on the safety-paint control and the tube ended above it. | Selected mismatch: the dust skirt is a flexible rubber/fabric sleeve, not painted structural steel. It now has a dedicated `dustSkirt` rubber control. The skirt is a hollow flared cuff with a steel clamp band, and the telescoping tube extends down to meet it. |

The five sample PNGs are the checked-in previews opened for this review. Open
issue and PR searches found no active target among these five assets. The only
correction selected was the bulk-loading-spout dust-skirt material assignment.

Contact sheet: [`preview-review-five-assets.png`](preview-review-five-assets.png).
The before and after source and renders are retained in `before/` and `after/`.

The local quality gate reports 59/60 industrial-plant assets passing. The one
outlier is `roller-conveyor-line`, outside this five-preview selection. The
edited `bulk-loading-spout` passes with three material controls, one preset and
one silhouette-geometry call.
