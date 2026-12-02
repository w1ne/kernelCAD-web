# Railway and apiary preview audit ledger (2026-12-02)

Six previews checked: the best next fix from the 2026-12-01 station-clock ledger
(`crossing-warning-light`), the two railway assets with open notes from earlier ledgers
(`level-crossing`, `rail-sleeper`) and three apiary assets that no earlier ledger covers.
Interference figures are from `node dist/cli/index.js interference`
(`verification/audit-interference.txt`).

| Asset | Verdict | Evidence |
| --- | --- | --- |
| `railway/crossing-warning-light` | **Fixed in this change.** | A red and an amber lamp on 110 mm centres overlapped (99 442 mm³) and overhung the 230 mm backplate. The two hoods merged into one bar. The post ran through the backplate (260 174 mm³). 12 interferences. |
| `railway/rail-sleeper` | Defect, best next fix. | The "sleeper" is a 300 x 250 x 48 mm slab: wider along the track than across it. The rail seats are 168 mm apart, so it reads as a pad, not a sleeper. No interferences. |
| `railway/level-crossing` | Defect. | Both rails sink 465 120 mm³ into the road slab and 240 000 mm³ into the deck panels. The two warning posts are bare T-bars with no lamps or crossbuck; each crossbar runs through its post. 8 interferences. |
| `apiary/langstroth-hive` | Plausible. | Reads as a Langstroth hive on a stand: two supers on a deep box, cover with a brick, landing board. The stand rails pass through the landing board (103 050 mm³ each). 40 interferences, mostly small. |
| `apiary/honey-extractor` | Plausible. | Reads as a manual radial extractor: drum, crank on a top bar, honey gate, legs. Rim bead and band are buried in the drum wall (47 967 mm³). 33 interferences. |
| `apiary/bee-smoker` | Plausible. | Reads as a bee smoker: fire can in a heat guard, hinged spout lid, bellows. Foot ring and lid are buried in the can (15 451 and 16 498 mm³). 39 interferences. |
