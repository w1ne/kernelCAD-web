# Industrial Plant cyclone separator

The [original preview](before.png) shows a capped round nozzle. From [above](before-plan.png), it points straight at the axis of the barrel. The [corrected preview](after.png) shows an open rectangular duct and an open outlet stack. The [corrected plan view](after-plan.png) shows how the duct approaches along the barrel wall. The tall stack opens below the lid, and the tapered shell ends at an open dust discharge. The steel roof and safety-painted rim retain the original palette.

The [12-second MP4](demo.mp4) replays local GLB exports from the original and corrected catalog source. It shows the two models from the inlet side, compares their plan views, then applies the `weathered` preset and changes scale to 0.80. The last comparison uses fixed framing. The [capture source](capture.ts) pins the original revision and records the camera and H.264 settings (1,024 × 512 at 24 fps).

The [native inspection bundle](native/manifest.json) records four orthographic views of the earlier `af95c6d6d` revision: its [left view](native/channels/rgb/left.png) shows the rectangular opening and its [top view](native/channels/rgb/top.png) shows the offset, but the roof is still fully painted there. Refreshing those views after the roof correction was blocked by CDP attachment timeouts on the existing Chrome sessions. The separately rerun [native interference check](native/interference.json) found zero penetrations at the corrected default scale.

## Five-preview audit

Reviewed the checked-in color previews at `dff1e9550af446f489302f98d0e370177dcf4b3d`. Searches found no open issue or PR targeting these five assets.

| Asset | Visible in the original preview |
| --- | --- |
| Cyclone separator | A capped side stub and stacked lower sections. The source and plan view confirm a radial, sealed connection. |
| Axial flow fan | Five blades and an open shroud read as an axial fan. Painted bracing crosses the lower opening. |
| Electric pallet jack | Twin forks and a tiller identify the equipment. The dark load rollers protrude at the fork tips. |
| Vibratory feeder | The upper steel deck reads as a solid slab. No sides are visible along the intended feed path. |
| Industrial stair tower | Open treads run between two painted landings. The upper landing has short side plates and the lower landing is open. |

## Local verification

The [GLB regression](../../../tests/integration/catalog/cycloneSeparatorPassages.test.ts) tests the offset inlet, intact radial wall, roof seal, upper tube, and dust opening at scales 0.65, 1, and 1.35. All three original exports fail at the inlet. The corrected exports keep all three passages open and retain solid wall material at the sampled positions.

The default catalog export has 608 triangles against a budget of 1,400. The generated page serves the regenerated preview and links to the existing Studio asset. Both color controls and both presets are available. This evidence covers local scene geometry and catalog export.

```sh
npx vitest run tests/integration/catalog/cycloneSeparatorPassages.test.ts
npx tsx artifacts/catalog-demos/industrial-plant-cyclone-separator-20261203/capture.ts
npx tsx scripts/renderCatalogPreviews.ts cyclone-separator
npx tsx scripts/rebuildCatalogEntries.ts industrial-plant/cyclone-separator
npx tsx scripts/checkChangedCatalogPreviews.ts --base dff1e9550
npx tsx scripts/buildCatalogPages.ts /tmp/kernelcad-cyclone-catalog-pages
node dist/cli/index.js interference --json catalog/kits/industrial-plant/cyclone-separator.kcad.ts
node dist/cli/index.js render inspect catalog/kits/industrial-plant/cyclone-separator.kcad.ts /tmp/kernelcad-cyclone-native \
  --width 512 --height 512 --views front,left,top,iso --no-watermark --screenshot-timeout 12000
```
