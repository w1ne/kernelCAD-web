# Railway preview audit ledger (2026-12-01)

Five railway previews checked: the best next fix from the 2026-11-28 platform-canopy ledger
(`station-clock`) and the four railway assets that no earlier ledger covers. With this ledger, all
40 railway assets have been checked at least once. Interference figures are from
`node dist/cli/index.js interference` (`verification/audit-interference.txt`).

| Asset | Verdict | Evidence |
| --- | --- | --- |
| `station-clock` | **Fixed in this change.** | Each hand was a bar centred on the pivot, so the hands formed an X. The dial stood 10 mm in front of the brass bezel. The top cap was a 240 x 180 mm box that hung 120 mm behind the clock. 13 interferences. |
| `crossing-warning-light` | Defect, best next fix. | Two 144 mm lamps on 110 mm centres overlap each other (99 442 mm³) and overhang the 230 mm backplate; the two hoods merge into one bar over both lamps. The post passes through the backplate (260 174 mm³). |
| `milepost` | Plausible, weak. | Reads as a post with a distance board and a "1" mark. The post passes through the board (465 520 mm³) and the foot. |
| `railway-lantern` | Plausible, weak. | Reads as a hand lamp with a bail handle. The lens band is above a box body, not a glass globe in a cage; the globe and top cap interpenetrate (116 214 mm³). |
| `luggage-stack` | Plausible, weak. | Reads as three stacked cases on two wheels. Cases are buried in each other (149 600 mm³) and the handles pass through the cases. Box-only, which is legitimate for cases. |
