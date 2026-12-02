# Recycling facility assets

This kit adds 153 original low-poly scene props covering inbound reception,
material sorting, baling, glass and plastics recovery, organics processing, and
residual management. Each `.kcad.ts` source exposes overall scale, two to four
material-specific color controls, and `weathered` and `highVisibility` presets.
Named parts receive different materials; drums, process vessels, rollers and
fittings use faceted profiles. Every asset keeps its triangle budget and has an
indexed rendered preview.

## Quality promotion

Five hero machines are rebuilt at about real size from turned profiles and
extruded sections: `twin-shaft-shredder` (interleaved hooked cutter discs on
hex shafts, flared hopper, a gearbox and finned motor at each end),
`windrow-turner` (tunnel frame on crawler tracks straddling a compost row,
flighted rotor, cab and roof power pack), `vertical-baler` (ribbed chamber,
standing main cylinder, mesh feed gate, latched bale door, tied bale on a
pallet), `recycling-trommel-screen` (inclined screen drum on riding tyres and
trunnions, feed hopper, overs chute, fines conveyor and pile) and
`overband-magnet-separator` (finned magnet and cleated cross belt hung from a
gantry over a loaded troughed conveyor, discharging into a scrap skip). Each
has four material-named controls, keeps `weathered` and `highVisibility`, and
gains a third preset; triangle budgets are 3,000 to 7,000.

The [horizontal baler refinement handoff](../../../artifacts/catalog-demos/recycling-facility-baler-quality-20261106/README.md)
records an in-place silhouette update to the existing `horizontal-baler` asset:
the open press mouth now shows the ram, hydraulic drive, discharge belt, and a
strapped cardboard bale. Its four editable material controls distinguish
painted steel, stainless steel, rubber, and recovered cardboard; the existing
`weathered` and `highVisibility` palettes remain. The export is 676 triangles
under the existing 1,800-triangle budget. No asset IDs or kit counts changed.

The [promotion demo bundle](../../../artifacts/catalog-demos/recycling-facility-promotion-20261104/README.md)
contains the material assignment source, invocation settings, verification
evidence, rendered preview comparisons, and inspected MP4. The
[original wave bundle](../../../artifacts/catalog-demos/recycling-facility-wave-20261103/README.md)
preserves the kit's initial creation record.

The [battery quarantine drum material review](../../../artifacts/catalog-demos/battery-quarantine-drum-material-review-20261111/README.md)
records a source-only color correction: its vermiculite sack now keeps a kraft
paper finish independent of the warning-alarm paint. The GLB regression,
before/after preview and local demo are in the bundle. The asset ID and
triangle budget are unchanged.

The [eddy-current separator shell material review](../../../artifacts/catalog-demos/eddy-current-separator-shell-material-review-20261111/README.md)
corrects the outer head shell to a dark nonconductive-composite finish while
preserving the existing `rotor` parameter key for saved overrides. The GLB
regression, five-preview audit ledger, before/after previews and local demo are
in the bundle. Geometry, presets, asset ID, triangle budget and kit count are
unchanged.

The [glass-crusher motor material review](../../../artifacts/catalog-demos/recycling-facility-glass-crusher-motor-material-review-20261111/README.md)
moves the separate drive motor from mill enamel to the existing painted-steel
finish. Its original parameter keys and four material controls remain intact;
the GLB regression, five-preview audit, before/after renders and inspected local
MP4 are in the bundle.

The [glass-breaker flail material review](../../../artifacts/catalog-demos/recycling-glass-breaker-flails-material-review-20261118/README.md)
routes all 16 flails through the existing `wearSteel` control. The handoff
contains a five-preview audit, the exported-GLB regression, same-view rotor
comparison and inspected local MP4.

The [infeed hopper outlet demo](../../../artifacts/catalog-demos/recycling-infeed-hopper-20261202/README.md)
shows the steel apron forming the floor and passing through the opening under
the metering drum. In Studio, set **Material in hopper** to **empty** to see
the apron pans and the opening.

These are visualization assets. They do not represent equipment specifications,
process performance, operator safety, regulatory compliance, or physical
acceptance.
