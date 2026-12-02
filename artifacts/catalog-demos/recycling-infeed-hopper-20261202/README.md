# Infeed hopper discharge repair

[Watch the nine-second MP4](demo.mp4) or compare the [original](before.png)
and [repaired](after.png) mixed-load previews. With **Material in hopper** set
to **empty**, the [original outlet](before-empty.png) shows a solid face.
The [repaired outlet](after-empty.png) shows the dark steel apron running
through the opening below the blue metering drum guard.
The [top view of the empty hopper](after-empty-top.png) shows the wear strips
between the apron and the sloped walls.

The video shows locally exported geometry from the
[CC0 model](../../../catalog/kits/recycling-facility/infeed-hopper.kcad.ts).
The load is static scene geometry.

## Five-preview audit

| Asset | Visible features and observation |
| --- | --- |
| Infeed hopper | Flared bunker, drum guard and side platform are visible. A solid front sheet separates the outside load from the bunker. Repaired in this change. |
| Dust extraction hood | Belt, tapered hood and elevated outlet duct make the extraction station recognizable. The open inspection door shows the belt. |
| Open-top roll-off skip | Long open rim, stiffened sides, front hook bar and floor rails identify the container. |
| Glass cullet skip | Sloped skip walls and lifting fittings frame a green heap with light and dark fragments. |
| Front-load material hopper | Tall flared mouth, splash wings, braced legs and side apron head distinguish it from the long infeed bunker. |

These observations are from the checked-in recycling facility previews at
`6c215d7e1bcf0d39117c0bda6b1880dbe59162ab`.

## Reproduce

From the repository root with Node and FFmpeg installed:

```sh
npx tsx artifacts/catalog-demos/recycling-infeed-hopper-20261202/capture.ts
npx tsx scripts/renderCatalogPreviews.ts infeed-hopper
npx tsx scripts/buildAssetCatalog.ts
npx tsx scripts/checkChangedCatalogPreviews.ts --base 6c215d7e1
npx vitest run tests/integration/catalog/infeedHopperDischarge.test.ts
```

The [capture source](capture.ts) exports both revisions as low-poly GLBs.
The first four seconds use the catalog's 35° yaw and 22° pitch. The final
five use 8° yaw and 8° pitch to show the empty discharge. The frames are
512 × 512 pixels per view, encoded as a 1024 × 512 H.264 video at 24 fps.
Frames at 2 and 6 seconds were inspected for color, caption readability and
the apron visible below the guard.

## Geometry verification

The [exported mesh test](../../../tests/integration/catalog/infeedHopperDischarge.test.ts)
checks clearance at two heights across the discharge, verifies that the upper
front wall remains, and measures the apron height in the bunker, through the
opening and near the head. It also checks the wear strip on each side at three
points along the bunker. All three cases passed at scales 0.7, 1 and 1.3. The
original source failed all three.

The default preview is 1,428 triangles against a budget of 1,800.
The changed-preview gate measured zero changed pixels against a fresh render.
The Recycling facility structural gate passed 153/153 (100%). The whole catalog
scored 2,396/2,402 (99.75%).
