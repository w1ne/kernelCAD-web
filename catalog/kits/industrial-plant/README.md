# Industrial Plant kit

Sixty original low-poly factory scene assets for process equipment, power and controls, material handling, lifting, access and safety. Sources are authored in kernelCAD in millimetres, Z up, with a base origin at z = 0. Every asset exposes editable scale and two to four material controls, with `weathered` and `highVisibility` presets. The models use multi-part silhouettes for process equipment, vehicles, and structures; box-based forms remain for rectilinear components. The catalog audit records source hashes, material controls, triangle counts, and rendered previews. Five hero machines (forklift truck, centrifugal pump, distillation column, industrial boiler and bridge crane) are rebuilt at about real size from turned profiles and extruded sections, with four material-named controls, a third preset each, and triangle budgets of 5,000 to 9,000.

The [industrial plant wave demo bundle](../../../artifacts/catalog-demos/industrial-plant-wave-20261102/README.md) retains the original kit capture and verification. The [2026-11-05 quality promotion bundle](../../../artifacts/catalog-demos/industrial-plant-quality-promotion-20261105/README.md) records the in-place material, preset, geometry, preview, and local validation work. Both bundles distinguish local source and preview checks from deployment and physical equipment acceptance.

The [rooftop air handler](rooftop-air-handler.kcad.ts) has three decorative
upward-facing fan faces with visible blades. The casing is solid underneath;
the asset does not model airflow. Its [review bundle](../../../artifacts/catalog-demos/industrial-plant-rooftop-fan-20261204/README.md)
records the preview audit, local before/after renders, and geometry checks.

The [cartridge filter housing](cartridge-filter-housing.kcad.ts) carries a lid
davit on two shell brackets in place of a detached miniature ladder, and shows
its bottom drain. Its [review bundle](../../../artifacts/catalog-demos/industrial-plant-cartridge-filter-davit-20261204/README.md)
records the preview audit, local before/after renders, and geometry checks.

The [2026-11-17 bridge crane material review](../../../artifacts/catalog-demos/industrial-plant-bridge-crane-hoist-motor-material-review-20261117/README.md) records the hoist-motor control correction, its before/after preview and regression evidence.

Open the [weigh hopper](weigh-hopper.kcad.ts) in Studio with
`?catalog=industrial-plant/weigh-hopper`. View it from above to see the empty
bin taper to the closed slide gate. Scale changes the bin, outlet and supports
together. The [weigh-hopper demo](../../../artifacts/catalog-demos/industrial-plant-weigh-hopper-20261203/README.md)
shows the cavity, underside and a smaller `weathered` variant.

The [electrical control cabinet](electrical-control-cabinet.kcad.ts) has three
front-facing indicator lenses on its left door. The existing display-and-indicator
glass control changes their color. The [indicator review](../../../artifacts/catalog-demos/industrial-plant-control-cabinet-indicators-20261204/README.md)
shows the local before/after export and scale checks.

The [chemical metering skid](chemical-metering-skid.kcad.ts) has a visible
control-box display driven by its `gaugeGlass` color. The [display review](../../../artifacts/catalog-demos/industrial-plant-chemical-metering-display-20261204/README.md)
shows the local before/after export and scale checks. This simplified scene prop
does not validate dosing equipment or its fluid connections.

The [process blower](process-blower.kcad.ts) has an open inlet and discharge
leading into an illustrative hollow casing. Its [review bundle](../../../artifacts/catalog-demos/industrial-plant-process-blower-openings-20261204/README.md)
contains the before/after previews and geometry checks. It is a scene prop,
not an airflow or manufacturing model.

The [screw conveyor](screw-conveyor.kcad.ts) has two support legs that reach
the tube and their feet. The [support review](../../../artifacts/catalog-demos/industrial-plant-screw-conveyor-supports-20261204/README.md)
shows the local before/after export and records other known limitations.

Open the [steam header manifold](steam-header-manifold.kcad.ts) in Studio with
`?catalog=industrial-plant/steam-header-manifold`. View it from the front to
see both steel saddles seat the header on the painted skid. The
[steam header demo](../../../artifacts/catalog-demos/industrial-plant-steam-header-saddles-20261203/README.md)
shows the supports at default scale and with the `weathered` preset at scale 0.80.

The Nov 29 horizontal-pressure-vessel review corrects the buried service gauge
into an externally mounted dial with separate steel case, light dial, glass
rim, pointer and stem. Its [review bundle](../../../artifacts/catalog-demos/industrial-plant-horizontal-pressure-vessel-gauge-material-review-20261129/README.md)
includes the five-preview ledger, before/after preview, regression, fresh index
and inspected MP4. This is a visual catalog correction, not pressure or
manufacturing validation.

The Nov 29 forklift review gives the seat cushion and back their own vinyl
control instead of grouping the upholstery with the tyres and floor mat. The
four material controls remain body paint, frame steel, rubber and seat vinyl;
the silver rims and LPG bottle retain their metal finish. Its
[review bundle](../../../artifacts/catalog-demos/forklift-seat-vinyl-material-review-20261129/README.md)
contains the five-preview ledger, before/after renders and material regression.

The Nov 30 electric-chain-hoist review replaces the smooth load rod with six
separated alternating links along the near side of the case, gives them a
nickel-color control, and shapes an open-throat load hook. Its [review bundle](../../../artifacts/catalog-demos/electric-chain-hoist-load-chain-review-20261130/README.md)
contains the five-preview ledger, source snapshots, before/after renders,
exported-GLB regression and local demo video. This remains a visualization prop,
not lifting or manufacturing validation.

The Nov 30 bulk-loading-spout review separates the flexible outlet dust skirt
from the painted steel frame. The skirt now has its own rubber control, a
hollow flared cuff whose collar grips the telescoping tube, and a steel
clamp band on the collar. Its [review bundle](../../../artifacts/catalog-demos/bulk-loading-spout-dust-skirt-material-review-20261130/README.md)
contains the five-preview ledger, source snapshots, before/after renders and
the exported-GLB regression.

The Nov 9 machine-detail follow-up refines the existing diesel generator,
belt conveyor, and distribution transformer after preview review. Their
material controls distinguish enclosure paint, radiator metal, rubber
isolators, belt rubber, porcelain insulation and copper terminals. The
generator has a visible louvered radiator and service controls; the conveyor's
support legs meet the deck and its belt rollers and drive motor are modelled;
the transformer has two fin banks and ribbed primary and secondary bushings.
Louver count, support-station count and radiator-fin count change geometry.
The [machine-quality handoff](../../../artifacts/catalog-demos/industrial-plant-machine-quality-20261109/README.md)
records source-driven variants, refreshed previews, local checks and an
inspected MP4. No asset IDs or kit counts changed.

The Nov 10 air-compressor refinement turns the existing model into a joined
receiver, saddle and skid package with a belt-driven motor, finned single/twin
pump, open guard, intake filter and pressure controls. Its 80/120-gallon
receiver choice changes the tank and frame geometry; four material controls
separate receiver steel, pump iron, motor paint and rubber. The default render
is 4,594 triangles under a 5,200 budget. The
[air-compressor handoff](../../../artifacts/catalog-demos/industrial-plant-air-compressor-quality-20261110/README.md)
records before/after previews, source variants, local checks and an inspected
MP4. No asset IDs or kit counts changed.

The Nov 10 chiller refinement replaces the block silhouette with paired
horizontal shell-and-tube vessels, dished heads, nozzles, a compressor and drive
motor, pipework, controls, support steel and a skid. Its compact/large shell
choice changes vessel and frame geometry; four material controls separate
shell steel, support steel, compressor paint and pipework. The default render
is 3,968 triangles under a 4,500 budget. The
[chiller handoff](../../../artifacts/catalog-demos/industrial-plant-chiller-quality-20261110/README.md)
records source variants, refreshed previews, local checks and an inspected
MP4. No asset IDs or kit counts changed.

The Nov 10 baghouse refinement moves the filter media inside the plenum,
connects four tapered hopper walls to the dust outlet, and extends the support
legs to the collector body. Its visible steel and safety-paint controls retain
the `weathered` and `highVisibility` palettes. The default render is 552
triangles under a 1,400 budget. The [semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-baghouse-semantic-review-20261110/README.md)
includes the audit ledger, before/after previews, regression test, local checks
and inspected MP4. No asset IDs or kit counts changed.

The Nov 11 positive-displacement-pump refinement makes the pump head distinct
from its motor: a bolted circular service cover, raised suction/discharge
flanges and an integral relief-return feature now sit on a separate skid with a
guarded coupling. The palette distinguishes pump steel, motor enamel and the
safety finish. The default render is 1,508 triangles under a 1,800 budget. Its
[semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-positive-displacement-pump-semantic-review-20261111/README.md)
records the five-preview ledger, before/after evidence, GLB regression, local
checks and inspected MP4. No asset IDs or kit counts changed.

The Nov 11 compressed-air-receiver material review gives the welded heads and
top nozzle necks the same steel control as the pressure shell; the safety
finish remains on the supports and skid. Geometry, scale, presets, and asset
count are unchanged. Its [semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-compressed-air-receiver-material-review-20261111/README.md)
records the five-preview ledger, before/after images, GLB color regression,
local checks, and inspected MP4.

The Nov 16 roller-conveyor review replaces the solid deck and lengthwise yellow
cylinder with an open bed of eleven crosswise steel rollers. The rollers have a
separate material control; the steel side rails and six support stations stay
connected. Its [semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-roller-conveyor-line-semantic-review-20261116/README.md)
records the five-preview ledger, before/after evidence, exported-GLB regression,
local checks, and inspected MP4. The change retains the existing asset ID and
does not make an engineering or manufacturing claim.

The Nov 17 reactor-vessel review assigns its roof lip and three shell stiffener
rings to the existing steel finish; access and safety-painted fittings are
unchanged. The [semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-process-reactor-rings-material-review-20261117/README.md)
records the five-preview ledger, source and preview snapshots, GLB regression,
full catalog integration result, index verification, and local MP4. No asset
IDs, geometry or kit counts changed.

The Nov 17 process-blower review gives the drive motor a separate enamel color
control; the base and raised outlet remain on safety paint. The model stays at
292 triangles under a 1,400-triangle budget. Its
[semantic-review handoff](../../../artifacts/catalog-demos/industrial-plant-process-blower-motor-material-review-20261117/README.md)
records the five-preview ledger, before/after source and preview, GLB regression,
catalog index refresh, local checks, and inspected MP4. No geometry or asset
count changed, and the branch is not deployed.

The Nov 27 palletizer-cell review replaces the original slab-like scene with a
static guarded work cell: posed six-axis robot, open mesh fencing and gate,
crosswise roller infeed, loaded timber pallet, and cartons. Concrete, steel,
safety paint, and carton colors have separate controls, with weathered and
high-visibility presets. The model uses a 12,000-triangle budget; it does not
claim motion, reach, safety, or manufacturing validation. The
[palletizer-cell handoff](../../../artifacts/catalog-demos/palletizer-robot-cell-semantic-review-20261127/README.md)
records the five-preview audit, before/after snapshots, GLB regression, catalog
index refresh, local checks, and inspected MP4. The earlier
[floor-material review](../../../artifacts/catalog-demos/palletizer-robot-cell-floor-material-review-20261117/README.md)
is superseded. The branch is not deployed.

The Nov 19 air-compressor review assigns the twelve cooling fins on the two
finned pump cylinders to the existing cast-iron control, matching the barrel
and head parts. Geometry, envelope, material controls and presets are
unchanged. The [pump-fin material handoff](../../../artifacts/catalog-demos/industrial-plant-air-compressor-pump-fin-material-review-20261119/README.md)
records the five-preview ledger, before/after render, exported-GLB regression,
fresh catalog index and inspected MP4. The branch is not deployed.

| id | asset | description | knobs |
| --- | --- | --- | --- |
| `vertical-storage-tank` | Vertical storage tank | Vertical liquid storage tank on four legs with a cone roof and breather vent, side nozzle, shell manway, and a caged access ladder bracketed to the shell up to a guarded roof landing. | scale · steel · safety paint |
| `horizontal-pressure-vessel` | Horizontal pressure vessel | Horizontal pressure vessel on saddle supports with end flanges, top nozzles and an externally mounted dial gauge with a steel case, light dial and glass rim. | scale · steel · safety paint · gauge case · gauge glass |
| `process-reactor-vessel` | Process reactor vessel | Tall process reactor with a bolted top head, access platforms, side ports and braced supports. | scale · steel · safety paint |
| `distillation-column` | Distillation column | Trayed column at about real size: clad shell with elliptical heads on a skirt, manways and process nozzles, three part-circle platforms with handrails, full-height caged ladder, overhead vapour line and top davit. | scale · cladding · structure · piping · skirt |
| `packed-scrubber-column` | Packed scrubber column | Packed scrubber tower with a wide sump, narrow stack, spray headers and ladder cage. | scale · steel · safety paint |
| `shell-and-tube-exchanger` | Shell and tube heat exchanger | Horizontal shell-and-tube heat exchanger with tube sheets, saddle feet and paired process nozzles. | scale · steel · safety paint |
| `plate-heat-exchanger` | Plate heat exchanger | Compact plate heat exchanger with a pack of cooling plates, tie bars and four connection ports. | scale · steel · safety paint |
| `evaporative-cooling-tower` | Evaporative cooling tower | Industrial cooling tower with a broad basin, tapered-looking shell and rooftop fan assembly. | scale · steel · safety paint |
| `flare-stack` | Flare stack | Braced elevated flare stack with a flare tip, three pilot burners, side flare header inlet and a guarded service platform reached by a stack-mounted ladder. | scale · steel · safety paint · concrete · flare tip |
| `process-water-silo` | Process water silo | Tall process silo with a roof cap, ring stiffeners, discharge hopper and four support legs. | scale · steel · safety paint |
| `centrifugal-pump` | Centrifugal process pump | End-suction pump set at about real size: spiral volute with discharge neck and suction nozzle, bolted flanges, ribbed bearing frame, half-round coupling guard and finned TEFC motor on a drip-rim baseplate. | scale · casing · motor · base · metal |
| `chemical-metering-skid` | Chemical metering skid | Chemical dosing skid with paired metering pumps, a shared manifold, gauges and a raised control box. | scale · steel · safety paint · gauge glass |
| `positive-displacement-pump` | Positive displacement pump | Compact external-gear pump scene prop with a horizontal motor, guarded coupling, bolted circular head, raised suction/discharge flanges and a relief return. | scale · steel · motor enamel · safety finish |
| `air-compressor` | Industrial air compressor | Horizontal receiver on saddles and skid with a belt-driven motor, finned single/twin pump, intake filter and pressure controls. | scale · receiver capacity · pump arrangement · receiver steel · pump iron · motor paint · rubber |
| `vacuum-pump-unit` | Vacuum pump unit | Vacuum pump package with a horizontal motor, exhaust silencer, intake pipe, base rails and steel gauge case with a glass lens. | scale · steel · safety paint · gauge glass |
| `process-blower` | Process blower | Industrial process blower with a broad intake housing, drive motor and raised discharge duct. | scale · steel · safety paint · motor enamel |
| `diesel-generator-set` | Diesel generator set | Packaged generator with a louvered radiator, isolated skid mounts, service door, controls and exhaust stack. | scale · louver count · enclosure paint · steel · radiator core · rubber |
| `industrial-boiler` | Industrial boiler | Packaged firetube steam boiler at about real size: banded shell on saddles and skid, dished doors, burner and blower housing with gas train and control panel, rear stack, stop and safety valves, water column with gauge glass. | scale · shell · trim · piping · gauge glass |
| `burner-management-skid` | Burner management skid | Burner management skid with a gas train, control cabinet, paired valves and a pilot stack. | scale · steel · safety paint |
| `steam-header-manifold` | Steam header manifold | Steam distribution header with five branch risers, isolation wheels and a raised pressure gauge. | scale · steel · safety paint · gauge glass |
| `rooftop-air-handler` | Rooftop air handler | Packaged rooftop air handler with intake and filter sections, exhaust fans and raised service feet. | scale · steel · safety paint |
| `centrifugal-chiller` | Centrifugal chiller | Water-cooled chiller package with two dished shell-and-tube vessels, a centrifugal compressor and drive motor, connecting pipework, controls cabinet and supported skid. | scale · shell package · shell steel · frame steel · compressor paint · pipework |
| `axial-flow-fan` | Axial flow fan | Axial flow fan with a faceted shroud, central hub, support frame and adjustable service mount. | scale · steel · safety paint |
| `baghouse-dust-collector` | Baghouse dust collector | Enclosed filter media inside a supported plenum, tapered dust hopper with outlet, service walkway and induced-draft fan. | scale · steel · safety paint |
| `cartridge-filter-housing` | Cartridge filter housing | Vertical cartridge-filter vessel with a quick-access lid, inlet and outlet pipes, a bottom drain and a lid davit. | scale · steel · safety paint |
| `cyclone-separator` | Cyclone separator | Open rectangular tangential inlet, a central outlet tube that extends into the chamber, and an open tapered dust discharge. [Preview audit and demo](../../../artifacts/catalog-demos/industrial-plant-cyclone-separator-20261203/README.md) | scale · steel · safety paint |
| `industrial-transformer` | Industrial distribution transformer | Oil-filled transformer with two fin banks, ribbed porcelain bushings, copper terminals, lifting lugs and wheel skids. | scale · radiator fin count · tank paint · steel · porcelain · copper |
| `electrical-control-cabinet` | Electrical control cabinet | Floor-standing control cabinet with twin doors, vent slots, indicator lamps and a plinth. | scale · steel · safety paint · gauge glass |
| `motor-control-center` | Motor control center | Motor-control-center lineup with three matching steel cabinet sections, operator panels and a shared cable base. | scale · steel · safety paint |
| `plc-control-rack` | PLC control rack | Open PLC rack with modular I/O cards, side rails, a communication module and wire duct. | scale · steel · safety paint |
| `variable-frequency-drive-cabinet` | Variable frequency drive cabinet | Drive cabinet with a large heat-sink back, status display, cooling fan and disconnect handle. | scale · steel · safety paint · gauge glass |
| `cable-tray-bridge` | Cable tray bridge | Raised cable tray bridge with perforated-looking rails, crossbars and two support frames. | scale · steel · safety paint |
| `belt-conveyor` | Belt conveyor | Straight conveyor with a rubber belt, transverse carrying and return rollers, guarded frame, adjustable support stations and drive motor. | scale · support stations · frame steel · belt rubber · roller steel · safety paint |
| `roller-conveyor-line` | Roller conveyor line | Straight gravity conveyor with transverse steel rollers, side rails and three support stations. | scale · structural steel · roller steel · safety paint |
| `screw-conveyor` | Screw conveyor | Inclined screw conveyor with an enclosed tube, drive gearbox, feed hopper and support saddles. | scale · steel · safety paint |
| `bucket-elevator` | Bucket elevator | Bucket elevator with a tall casing, front inspection cutaway showing the contained bucket belt, boot housing, head pulley cover and service ladder. | scale · steel · safety paint · belt rubber · bucket polymer |
| `vibratory-feeder` | Vibratory feeder | Vibratory feeder with a wide feed pan, coil supports, drive unit and hopper transition. | scale · steel · safety paint |
| `weigh-hopper` | Weigh hopper | Open-top batch weigh hopper with a tapered wear-lined cavity, four load-cell mounts and a closed discharge slide gate. | scale · steel · safety paint · wear liner |
| `bulk-loading-spout` | Bulk loading spout | Bulk loading spout with a telescoping outlet meeting a flexible rubber dust skirt, overhead frame and hoist motor. | scale · steel · safety paint · dust skirt rubber |
| `palletizer-robot-cell` | Palletizer robot cell | Guarded static palletizing cell with an articulated robot, mesh fence and gate, roller infeed, and timber pallet loaded with cartons. | scale · concrete · steel · safety paint · carton |
| `bridge-crane` | Bridge crane | Double-girder top-running bridge crane in one runway bay at about real size: columns with corbels, runway beams and rails, end trucks, box girders, walkway, crab trolley with hoist drum, rope falls, hook block and pendant. | scale · girder · building · hoist · hook |
| `gantry-crane` | Gantry crane | Mobile gantry crane with paired portal frames, caster trucks, crossbeam and chain hoist. | scale · steel · safety paint · rubber |
| `jib-crane` | Jib crane | Floor-mounted jib crane with a base plate, mast, cantilevered boom, brace and chain block. | scale · steel · safety paint |
| `electric-chain-hoist` | Electric chain hoist | Compact electric chain hoist with trolley, nickel-plated visible chain links, hook block, open-throat load hook and suspension eye. | scale · steel · safety paint · nickel-plated load chain |
| `forklift-truck` | Forklift truck | Counterbalance LPG forklift at about real size: rounded counterweight, drive and steer tyres, two-stage mast with lift and tilt cylinders, carriage with load backrest and L-shaped tines, overhead guard, vinyl seat, steering and silver LPG bottle. | scale · body · frame steel · rubber · seat vinyl |
| `electric-pallet-jack` | Electric pallet jack | Walk-behind electric pallet jack with twin forks, steer tiller, battery case and load rollers. | scale · steel · safety paint · rubber |
| `scissor-lift-table` | Scissor lift table | Mobile scissor lift table with crossed lifting arms, platform deck, casters and control box. | scale · steel · safety paint · rubber |
| `pallet-rack-bay` | Pallet rack bay | Warehouse pallet-rack bay with braced uprights, three beam levels and safety foot plates. | scale · steel · safety paint |
| `machine-guard-enclosure` | Machine guard enclosure | Modular machine guard with mesh-like infill panels, a framed service door and corner feet. | scale · steel · safety paint |
| `pipe-rack-bay` | Pipe rack bay | Pipe rack bay with cross-braced uprights, a raised service beam and three parallel utility lines. | scale · steel · safety paint |
| `grating-walkway-module` | Grating walkway module | Industrial grated walkway module with bearer beams, support legs, kick plates and handrails. | scale · steel · safety paint |
| `maintenance-platform` | Maintenance platform | Raised maintenance platform with toe boards, guarded perimeter, access ladder and braced legs. | scale · steel · safety paint |
| `industrial-stair-tower` | Industrial stair tower | Switchback stair tower on four braced corner posts: two flights of open grating treads on plate stringers climb from grade to a mid landing and back to a top landing, with handrails on both sides of each flight and guardrails round both landings. | scale · steel · grating · safety paint |
| `vertical-cage-ladder` | Vertical cage ladder | Fixed vertical access ladder with evenly spaced rungs, side rails and a wraparound safety cage. | scale · steel · safety paint |
| `steel-access-gate` | Steel access gate | Self-closing industrial access gate with a hinge post, framed infill and raised toe plate. | scale · steel · safety paint |
| `valve-manifold-station` | Valve manifold station | Process valve station with parallel pipe runs, isolation wheels, gauges and a support frame. | scale · steel · safety paint |
| `pressure-relief-valve` | Pressure relief valve | Spring-loaded pressure relief valve with inlet flange, bonnet, adjustment cap and lift lever. | scale · steel · safety paint |
| `inline-flow-meter` | Inline flow meter | Inline flow meter with flanged pipe ends, instrument body, readable display block and cable gland. | scale · steel · safety paint · gauge glass |
| `compressed-air-receiver` | Compressed air receiver | Compressed-air receiver tank with saddle feet, drain valve, top port and pressure gauge. | scale · steel · safety paint · gauge glass |
| `mobile-tool-cart` | Mobile industrial tool cart | Mobile shop-floor tool cart with two trays, drawer cabinet, push handle and caster wheels. | scale · steel · safety paint · rubber |

The Nov 17 semantic preview review changed the rooftop air handler's service
casing and access doors to the steel finish, with a separate dark fan-hardware
control; its safety-painted base remains distinct. The [review handoff](../../../artifacts/catalog-demos/industrial-plant-rooftop-air-handler-material-review-20261117/README.md)
contains the five-preview ledger, before/after renders, GLB color regression,
index verification and inspected local demo. It does not claim simulation,
deployment or hardware acceptance.

The Nov 17 scissor-lift-table material review assigns both matched scissor-arm
pairs to the same structural-steel control. The [review handoff](../../../artifacts/catalog-demos/industrial-plant-scissor-lift-table-arm-material-review-20261117/README.md)
contains the five-preview ledger, before/after renders, GLB regression, index
verification and inspected local demo. The correction is a finish assignment;
geometry, controls and triangle budget are unchanged.

The Nov 17 process-water-silo review assigns the visible top nozzle, side nozzle
and lower outlet transition to the existing steel control; safety paint remains
on the roof lip, ring band, access rails and support legs. The [review handoff](../../../artifacts/catalog-demos/industrial-plant-process-water-silo-nozzle-material-review-20261117/README.md)
contains the five-preview ledger, before/after renders, GLB regression, index
verification and inspected local demo. Geometry and triangle budget are
unchanged.

The Dec 4 inline flow meter review exposes its cable entry on the transmitter
housing. The [handoff](../../../artifacts/catalog-demos/industrial-plant-inline-flow-meter-gland-20261204/README.md)
contains the five-preview ledger, before/after renders, local workflow video,
and exported-geometry regression. This is illustrative scene geometry.

## Use a catalog asset

Search by object name through the catalog tools, or open a known asset directly in Studio with `?catalog=industrial-plant/<id>`. For example, `?catalog=industrial-plant/bridge-crane` opens the crane source with its scale and palette controls. Exported catalog meshes are low-poly scene props; their geometry is not an engineering specification for real plant equipment.

## Rebuild and verify

The Nov 2 wave generator recreates the original kit and would overwrite later
source refinements, including this chiller. The checked-in `.kcad.ts` files are
the current design sources; regenerate derived catalog data and pages from those
files with the commands below.

```sh
npx tsx scripts/renderCatalogPreviews.ts centrifugal-chiller
npx tsx scripts/buildAssetCatalog.ts
npx eslint catalog/kits/industrial-plant/
npx vitest run tests/integration/catalog/
npx tsx scripts/buildCatalogPages.ts /tmp/kernelcad-industrial-plant-pages
```

## Licence and provenance

Every asset and any export from it are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Geometry is modeled from scratch with kernelCAD primitives. No downloaded, traced, converted or decimated meshes, textures or palettes are included.
