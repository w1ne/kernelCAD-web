# Industrial stair tower: four-post braced switchback frame

The original preview showed a stair tower with only two posts, both on the centre line (x = ±185, y = 0). Both 310 mm deep landings cantilevered from them. The lower landing deck stood about 335 mm above grade with no stair up to it. The one flight had no handrail, and its stringers were 22 mm bars. The description named "cross braces", but the source had one horizontal bar.

The tower now stands on four corner posts with base plates. Side girts under both landings tie the posts. Each side has an X brace in each bay, and the +Y end has one in the lower bay. The -Y end stays open at grade as the entry. Two straight flights form a switchback. Flight A climbs +Y from grade on the -X side to a mid landing at 460 mm. Flight B climbs -Y from the mid landing on the +X side to a top landing at 920 mm. Each flight has eight equal 57.5 mm risers over seven 60 mm goings (about 44°). The treads are open grating between 10 mm plate stringers. The stringer feet stand on grade or on the mid landing, and the stringer tops are cut square against the landing front beams. Each flight has a handrail on each side, on three posts, with its centreline 160 mm above the nosing line. Each landing is a grating deck on a front and a rear beam. Each landing has top and mid guardrails on its open sides. On the top landing a guard also closes the edge above flight A. The -Y posts continue above the top landing as its guard corners. The +Y posts stop at the top girts.

A `grating` colour control (galvanized grating) is added. The `weathered` preset sets it. The asset has 1,352 triangles. The budget is raised from 1,400 to 1,800 for headroom; the previous asset used 192.

The [before](before.png), [after](after.png), [weathered variant](variant.png) and [comparison](comparison.png) are local software renders. The [workflow video](demo.mp4) records a local source export and then shows its generated renders. The [capture source](capture.ts), [recording settings](record-workflow.sh) and [video metadata](video-probe.json) are kept. Frames at 4 s, 15 s and 21 s were inspected. The terminal runs the export. The weathered variant shows darker steel, grating and paint. The comparison shows the two-post original on the left and the braced four-post switchback on the right. Four further views were rendered and inspected locally: side elevation (yaw 90°), end elevation (yaw 0°), and two oblique views. In these views the flights alternate, each stringer foot is on grade or on the landing, and no rail crosses a tread. This is a stylised scene prop. Its proportions are not to one real scale. It makes no code-compliance or structural-load claim.

## Five-preview ledger

The local previews at `ed2d9d2f6` were inspected on 2026-12-04. None was the subject of an open issue or PR at selection. These observations are limited to the shown view and source.

| Asset | Observation |
| --- | --- |
| Industrial stair tower | Two centre-line posts, cantilevered landings, no stair from grade, no handrail. Corrected here. |
| Maintenance platform | Four legs, a guarded deck and a three-tread stair. In this view the stair-side rails are a horizontal fence at deck-guard height, not sloped handrails, and the stair foot looks to stop above grade. Not confirmed from source. Best next fix candidate. |
| Grating walkway module | Deck with bearers, kick plates and handrails on two 34 mm legs on the centre line. This is plausible as T-supports, but no cross arm is shown under the bearers. Not changed. |
| Vertical cage ladder | Two rails, eight rungs and a four-hoop cage on the upper part, with rail extensions. Plausible. |
| Industrial boiler | Firetube shell on a skid with a burner, stack, safety valves and a gauge glass. Plausible. |

## Verification

The [geometry regression](../../../tests/integration/catalog/industrialStairTowerFrame.test.ts) runs at scales 0.65, 1 and 1.35. For each of 95 joints, it checks that one witness point is inside both exported faceted meshes. The joints are: post to base plate, girt to post, both ends of each brace diagonal to a post, the landing deck to the girts and beams, the beams to the girts or posts, each guard to its beam and post, each stringer to the landing front beam (and flight B's foot to the mid landing), each handrail post to its stringer, and each tread to both of its stringers. It also checks that flight A starts at grade and that the eight risers of each flight, up to each landing, are all 57.5 mm. All three cases [fail on the original](baseline-test.txt) at the first joint, because the original lacks the `post-0` part. That record is not evidence about the original geometry; the ledger observation and the before render are that evidence. Two mutations were tried. Flight B's stringers lifted 3 mm off the mid landing made all three cases fail. Brace ends shortened from 355 mm to 340 mm made all three cases fail.

The asset entry was regenerated with `scripts/rebuildCatalogEntries.ts industrial-plant/industrial-stair-tower`, and the preview was re-rendered after it. The kit README row is updated by hand. `checkCatalogQuality.py --kit industrial-plant` passes 59 of 60; the failing `roller-conveyor-line` is not changed here.

An independent review of the first revision approved it and made two low findings. First, the treads went only 1 mm into each stringer, so the tread witness points were 0.5 mm from an edge. The treads are now 176 mm wide, so each goes 3 mm into each stringer, and the witnesses are 1.5 mm inside. Second, a source comment gave the wrong side for the stringer plate thickness. The comment is corrected, and the handrail height is now stated as a centreline height.
