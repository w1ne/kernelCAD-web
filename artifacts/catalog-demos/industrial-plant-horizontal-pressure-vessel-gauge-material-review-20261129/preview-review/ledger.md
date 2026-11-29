# Five-preview semantic audit — 2026-11-29

PR #1258 was checked first: merged on 2026-11-14 with all recorded required CI checks successful. No open PR or issue targeted any of these selected assets when the audit began.

| Asset | Preview finding | Decision |
| --- | --- | --- |
| industrial-plant/air-compressor | Receiver tank, motor, reciprocating pump, belt guard and pressure fittings read as a compressor package. | No mismatch selected. |
| industrial-plant/bridge-crane | Double girders, end trucks, runway, trolley, hoist and hook read as an overhead crane. | No mismatch selected. |
| industrial-plant/evaporative-cooling-tower | Necked shell, basin, fan deck and twin axial fans read as a cooling tower. | No mismatch selected. |
| industrial-plant/industrial-transformer | Tank, radiator banks, bushings, terminals and wheel skid read as a distribution transformer. | No mismatch selected. |
| industrial-plant/horizontal-pressure-vessel | Vessel, saddles and nozzles read correctly. The gauge glass color covered a whole cylinder embedded in the shell, leaving a small turquoise shard instead of a readable instrument. | Selected material mismatch; gauge is now a mounted assembly with separate steel stem/case, light dial and glass rim. |

Source and preview hashes are recorded in `hashes.json`. Before/after copies and the reviewed preview images are retained beside this ledger.
