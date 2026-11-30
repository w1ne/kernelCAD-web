---
name: kernelcad-parts
description: Bundled parts catalog — discover, fetch, and mate standard fasteners, mechanical elements, bearings, motors, headers, and connectors. Use whenever a model needs a reusable component instead of hand-modeled placeholder geometry.
---

# kernelcad-parts

Load this skill when the agent needs a standard component (fastener, motion
element, bearing, NEMA stepper, pin header, JST-XH housing) and does not
already know a STEP file path.

The catalog ships **bundled** with the npm package — `npm install` resolves
every bundled id offline. When a query has no bundled match, discovery and
fetch fall through to a built-in public parts catalog by default (see "Remote
tier" below), so kernelCAD can find off-the-shelf parts it does not bundle.
Set `KERNELCAD_PARTS_BASE_URL=off` to stay offline on the bundled seed only.

## Four-tool discovery flow

When the agent does not know which id covers the intent, walk the discovery
chain. Each step narrows the search:

1. `inspect({ of: 'part-categories' })` → top-level buckets (e.g. `fastener`, `bearing`,
   `motor`, `connector`, `shaft`).
2. `inspect({ of: 'part-families', category })` → families within the bucket
   (e.g. `socket-head-cap-screw`, `deep-groove-ball-bearing`).
3. `find_part` `{ query, family?, standard?, tag?, licenseClass? }` → ranked
   records that match the fuzzy query plus filters. Tokens AND-combine;
   cross-facet filters AND-combine. `licenseClass` (`'permissive'` |
   `'share-alike'` | `'fetch-only'`) filters by redistribution license; records
   with no class are treated as `permissive` (the bundled catalog).
4. `fetch_part` `{ id }` → resolves the id to a record, writes the STEP into
   the cache, returns the cache path + sha256.

For tasks where the id is already known, skip straight to `fetch_part` or
use the typed `lib.standard.*` shortcuts.

### Fetch-by-URL (parts not in the catalog)

For a hash-verified STEP or GLB model file, call `fetch_part` with
`includeModel: true` or a `model` object:
`fetch_part({ model: { url, sha256, source, license, expectedBboxMm? } })` for a
direct asset, or `fetch_part({ id, includeModel: true })` / `{ query: <MPN>,
includeModel: true }` to resolve through the catalog. Explicit URLs require a
64-character `sha256` and `source`/`license` provenance. The tool caches
URL-fetched assets by content digest and compares STEP bounds, or GLB POSITION
accessor bounds when present, dimension-by-dimension with `expectedBboxMm`
(default relative tolerance 25%, `toleranceRatio` to change it). A GLB without
usable accessor bounds reports `not_checked`; missing or ambiguous catalog
results are returned with a specific `errorCode`. This resolves a model asset
but does not place it or perform a fit check.

`fetch_part { url }` pulls geometry on demand from an **allowlisted** host
(GitHub/GitLab raw + release-asset hosts and the kernelCAD parts host) — it is
cached locally, never re-hosted (`redistribution: 'fetch-only'`):

- A `.step`/`.stp` URL → inspected, connectors synthesized, returned as a record.
- A `.stl`/`.dae`/`.obj` URL → returned as a `mesh-import` handle (non-BREP,
  `attributes.geometryKind = 'mesh'`) for blockout/reference.
- A **vendor configurator** URL (igus/MISUMI/Pololu/TraceParts) → NOT fetched;
  returns `{ kind: 'link_out', url, instruction }`. Download the STEP from the
  configurator and ingest it locally with `fetch_part { file }`.
- A disallowed host → `{ error: 'url_host_not_allowed' }`.

## Authoring surface

Inside a `.kcad.ts` script, three entry points cover the matrix:

```typescript
// 1. Generic verbs — work for ANY id (bundled or remote).
const motor = await lib.fetchPart('nema-17');
const matches = await lib.findPart('M3 screw');

// 2. Typed shortcuts — bundled-only, autocomplete-friendly.
const bolt    = await lib.standard.boltSHCS({ thread: 'M3', lengthMm: 12 });
const nut     = await lib.standard.nutHex({ thread: 'M3' });
const washer  = await lib.standard.washerFlat({ thread: 'M3' });
const bearing = await lib.standard.bearing608();
const stepper = await lib.standard.nema17();
const header  = await lib.standard.pinHeader254({ pins: 8 });
const servo   = await lib.standard.mg995();   // also MG996R; datasheet envelope, no ear holes/spline/horn
const mini    = await lib.standard.mg90s();   // datasheet envelope; see attributes.notModelled
const conn    = await lib.standard.jstXH({ pins: 4 });

// 3. Table-driven fasteners (lib.part / lib.stack) and hole-driven insert.
const screw   = await lib.part({ family: 'socket-head-cap-screw', thread: 'M5', lengthMm: 16 });
const stack   = await lib.stack({ thread: 'M5', gripMm: 10, mode: 'bolt' });
const fitted  = await lib.insert(plate, { diameterMm: 5.5, family: 'socket-head-cap-screw', mode: 'bolt' });

// 4. Machining-fixture hardware (same lib.part path, fixture families).
const tNut    = await lib.part({ family: 't-slot-nut', thread: 'M10' });
const stud    = await lib.part({ family: 'clamping-stud', thread: 'M10', lengthMm: 80 });
const clamp   = await lib.part({ family: 'strap-clamp', thread: 'M10' });
const block   = await lib.part({ family: 'step-block', thread: 'M10' });
```

`lib.fetchPart('iso-4762-m3x12')` and
`lib.standard.boltSHCS({ thread: 'M3', lengthMm: 12 })` resolve to the same
record; pick the typed call when arguments are static, the generic call
when ids are computed. `lib.part` resolves the same catalog ids from the
family table; the `lib.standard` fastener shortcuts go through `lib.part`, so
they take `detail` too.

The catalog records for the fastener, nut and washer families now carry
`attributes.verified*`: the stocked thread range, the sampled length range,
the requirement names and the point/boundary count from the S3 range-proof CI
job (`npm run test:standard-part-ranges`). Read those before quoting a
range; they say "checked, not proven", and parts outside the first slice are
listed in `STANDARD_PART_RANGE_REMAINING` instead of being claimed.

## Standard and hobby mechanical elements

Wave 1 adds twelve nominal, analytic families. `lib.part` synthesizes their
solids in memory and attaches named connectors and `catalogPart` metadata;
`lib.standard.*` exposes the same family path with typed shortcuts. Length is
parametric for rails, extrusions, and leadscrews (50–2000, 50–3000, and
50–1500 mm respectively). Use the industry size token as `size`:

| Family | Sizes |
|---|---|
| `linear-rail` / `linear-carriage` | MGN7/9/12/15, HGR15/20/25; MGN7C/H through MGN15C/H, HGH15CA, HGH20CA, HGW20CC, HGH25CA |
| `aluminum-extrusion` | 2020, 2040, 2060, 3030, 4040, 4080, v-slot-2020, v-slot-2040 |
| `extrusion-bracket` / `extrusion-t-nut` | 2020/3030/4040 corner and plate forms; 20-series M3/M4/M5, 30-series M5/M6, 40-series M6/M8 |
| `linear-bearing` / `shaft-support` | LM6UU–LM20UU; SK8/SK10/SK12/SK16 and SHF8/SHF10/SHF12 |
| `leadscrew` / `leadscrew-nut` | Tr8x2/Tr8x4/Tr8x8; T8-flange and T8-anti-backlash |
| `shaft-collar` / `shaft-coupler` | 5–20 mm solid and split collars; jaw-5x5 through jaw-10x12 and beam-5x5 through beam-8x8 |
| `timing-pulley` | GT2 16T/20T/30T/36T/40T/60T bores, plus 20T idlers |
| `robot-wheel` | TT-65x24, N20-34x7, N20-43x19, omni-60mm |
| `ball-caster` | metal-15mm, metal-20mm, pololu-3-8, pololu-1-2 |
| `hex-standoff` | M2-FF, M2-MF, M2.5-FF, M2.5-MF, M3-FF, M3-MF (lengthMm: 3–100 mm) |
| `motor-bracket` | TT, N20, NEMA17, SG90, MG996R |
| `battery-holder` | 18650-1S, 18650-2S, AA-4S |
| `flanged-hub` | 3mm, 4mm, 5mm, 6mm, TT |

```typescript
const rail = await lib.standard.linearRail({ size: 'MGN12', lengthMm: 300 });
const carriage = await lib.standard.linearCarriage({ size: 'MGN12H' });
const extrusion = await lib.standard.aluminumExtrusion({ size: '2020', lengthMm: 450 });
const nut = await lib.standard.extrusionTNut({ size: '20-M3' });
const pulley = await lib.standard.timingPulley({ size: 'GT2-20T-5', beltWidthMm: 9 });
const bearing = await lib.part({ family: 'linear-bearing', size: 'LM8UU' });
const screw = await lib.part({ family: 'leadscrew', size: 'Tr8x8', lengthMm: 300 });
const wheel = await lib.standard.robotWheel({ size: 'TT-65x24' });
const caster = await lib.standard.ballCaster({ size: 'pololu-3-8' });
const standoff = await lib.standard.hexStandoff({ size: 'M3-MF', lengthMm: 20 });
const bracket = await lib.standard.motorBracket({ size: 'NEMA17' });
const battery = await lib.standard.batteryHolder({ size: '18650-2S' });
const hub = await lib.standard.flangedHub({ size: '4mm' });
```

The corresponding shortcuts are `linearRail`, `linearCarriage`,
`aluminumExtrusion`, `extrusionBracket`, `extrusionTNut`, `linearBearing`,
`shaftSupport`, `leadscrew`, `leadscrewNut`, `shaftCollar`, `shaftCoupler`,
`timingPulley`, `robotWheel`, `ballCaster`, `hexStandoff`, `motorBracket`,
`batteryHolder`, and `flangedHub`. `find_part` accepts queries such as `MGN12 350`, `MGN12H`,
`2020 extrusion 450`, `LM8UU`, `SK8`, `Tr8x8 300`, `T8 flange nut`,
`jaw coupler 5x8`, `shaft collar 8`, `GT2 20T`, `TT wheel 65x24`, `N20 wheel`,
`pololu ball caster`, `M3 standoff 20`, `NEMA17 motor bracket`, `18650 battery holder`,
and `flanged hub 5mm`; stocked exemplars are
available through `fetch_part` by their returned ids. Rails expose
`base-mount`, `rail-axis`, `end-a`, and `end-b`; carriages expose `rail-mate`,
`top-mount`, `front-end`, and `rear-end` for assembly mates. Standoffs expose
`top-face`, `bottom-face`, `top-thread`, `bottom-thread`, and `stud-tip` (MF); brackets expose
`motor-mount-face`, `motor-hole-1/2`, `base-mount-face`, and `base-hole-1/2`; wheels expose
`bore-front`, `bore-rear`, `rim-front`, `rim-rear`, and `ground-contact`; ball casters expose
`mount-flange`, `mount-hole-1/2`, and `ball-contact`; battery holders expose
`floor-face`, `mount-hole-1/2`, and `wire-exit`; flanged hubs expose
`shaft-bore`, `flange-face`, and `mount-hole-1..4`.
All standard robotics components carry vendor-agnostic sourcing metadata (`vendor`,
`buy_url`, `sku`/`mpn`, `moq`, `provenance`) ready for LabWired BOM alignment
across suppliers including Pololu, McMaster-Carr, Amazon, AliExpress, DigiKey,
and RobotShop.

These solids are nominal reference envelopes with connector frames, not
tolerance-certified purchasing geometry. Check the manufacturing drawing for
the selected size before using it as a fit or hardware acceptance claim. The
end-to-end slide workflow is in
[`examples/parts/standard-elements-wave1.kcad.ts`](../../../examples/parts/standard-elements-wave1.kcad.ts).

## Fastener table — lib.part and lib.stack

`lib.part({ family, thread, lengthMm })` builds one stocked fastener:
socket-head (ISO 4762, M2–M20), button-head (ISO 7380, M3–M10), countersunk
(ISO 10642, library stocks M3–M12; head, socket and reference b follow the 2004 table; ISO 10642:2026 covers M2–M20 and its dimension tables were not used), full-thread hex (ISO 4017,
M3–M20) and partial-thread hex (ISO 4014, M2–M12) screws and bolts,
headless set screws (ISO 4026, M3–M12) and threaded rod (DIN 975, M3–M12 ×
250/1000), hex nuts (ISO 4032, M2–M20), lock nuts (DIN 985, M3–M12), flat
washers (ISO 7089, M2–M20) and lock washers (DIN 127B, M3–M12). Screws need
a stocked length, and the stocked lengths are per thread (the standard's
preferred series), not one list for every size; an unknown family, thread or
length fails with a diagnostic that names the stocked values. A length below
the ISO 4014 minimum is refused and the message names ISO 4017
(`hex-head-bolt` / `lib.standard.boltHex`). `lib.standard.boltHexPartial`
is the ISO 4014 shortcut.

DIN 912, DIN 7991, DIN 931 and DIN 933 are search names for ISO 4762,
ISO 10642, ISO 4014 and ISO 4017. The family id and the BOM designation stay
on the ISO document (`ISO 4762 M5x16 - 8.8`, `ISO 4014 M6x30 - 8.8`,
`ISO 10642 M5x16 - 08.8`, `ISO 4032 M6 - 8`, `ISO 7089 M6 - 200 HV`).
The ISO 10642:2026 steel class marking writes a leading zero. Pass
`propertyClass: '10.9'` for `010.9` on ISO 10642 and `10.9` on the other
screws. That prefix is the callout only. The class is a nominal callout, not a certified property.
`find_part` with a DIN or ISO name returns that designation. An ISO 10642
size outside M3–M12 fails and the message names the M2–M20 standard range
and the library limit. `lib.part` builds the solid even when the committed
seed catalog has not been regenerated; `fetch_part` of a new id still needs
the catalog files.

`detail` picks the solid, on `lib.part`, `lib.stack`, `lib.insert` and the
`lib.standard` fasteners:

- `'full'` (default): the hardware as its standard draws it. Hex socket with
  a 118° drill point, ISO 4762 head chamfer and under-head fillet, ISO 7380
  dome, ISO 10642 90° cone, ISO 4017 30° crown chamfer and washer face, ISO
  4032 nut chamfered and countersunk on both faces with an internal thread,
  ISO 4026 flat point, DIN 127B split. Threads are the ISO 68-1 profile at
  the ISO 261 coarse pitch with a chamfered start; ISO 4762 / ISO 10642
  screws carry the partial thread length b by a rule close to the standard's
  table. ISO 10642 reference b is the 2004 Table 1 value. ISO 4014 b, from the tip, is 2d+6 up to 125 mm, 2d+12 through
  200 mm, and 2d+25 above that; the plain shank under the head is l − b.
  Threads over 100 turns (all DIN 975 rod) are the profile revolved as
  rings, flagged `threadForm: 'annular'` on the part record.
- `'envelope'`: nominal head plus a nominal-Ø shank, a nut with a nominal
  bore. Fast; use it for big assemblies.

Cost of `'full'`: ~4–6 s for the first build of each distinct part (copies
after that are cached, so 8 M6 bolts + nuts add ~12 s), and 3 s (M3 × 10) to
27 s (M20 × 100) to mesh one threaded part for display or render.

Interference, installation, pair-tolerance, DFM-clearance and rest-pose
checks measure the nominal envelope at either detail: a modeled thread in its
clearance hole, tapped hole or nut is not a clash. The envelope follows moves
and rotations; a boolean on the fastener drops it. Mass and BOM volume use the
drawn solid (the envelope overestimates a threaded screw by ~20 %). The
bundled catalog STEP files hold the envelope detail.

`lib.stack({ thread, gripMm, mode, protrusionPitches? })` returns `lengthMm` plus the members,
each positioned against a seat at z = 0 (the grip's top face).
`mode: 'screw'` places the screw alone; `mode: 'bolt'` adds a washer under
the head and a washer plus hex nut on the back. The screw length is the
shortest stocked one at or above head washer + grip + tail washer + nut +
`protrusionPitches` × pitch (default 2 pitches of thread past the nut's outer
face; socket heads are the only family `lib.stack` plans, and `lib.insert`
applies the same rule to its through-bolt stacks). Bolt-mode results carry
`protrusionMm`, the tip's distance past the nut. A grip no stocked length can
reach fails with `invalid-args` naming the length it needed; it never falls
back to a short bolt. Nut heights are ISO 4032:2023 m max (M5 4.7, minimum
4.4; M6 5.2, minimum 4.9; M8 6.8, minimum 6.44; M10 8.4, minimum 8.04).
The solid and the stack use m max. Example: a 12 mm M5 grip needs
1 + 12 + 1 + 4.7 + 1.6 = 20.3 mm, so the stack takes an M5 × 25.
`planStackFor('hex-head-bolt-partial', …)` and `lib.insert` with that
family refuse a grip that would leave the nut on the plain shank and
name ISO 4017. `lib.stack` itself still plans a socket head.

## Hole-driven insert — lib.insert

```typescript
const fitted = await lib.insert(plate, {
  diameterMm: 5.5,                       // or near: [x, y, z] to seed from one hole
  family: 'socket-head-cap-screw',      // or button-head-cap-screw / flat-head-countersunk / hex-head-bolt-partial
  mode: 'bolt',                          // or 'screw'
  gripMm: 6,                             // defaults to the bore's wall length
  seat: 'auto',                          // 'none' or 'counterbore' also accepted
});
// fitted.shape  — the plate with seats cut
// fitted.holes  — one placed stack per hole: screw (+ headWasher, tailWasher, nut)
```

The holes already on the shape drive everything. Sizing reads the bore
diameter against ISO 273 clearance (Ø2.4 M2, Ø2.9 M2.5, Ø3.4 M3, Ø4.5 M4,
Ø5.5 M5, Ø6.6 M6, Ø9 M8, Ø11 M10, Ø13.5 M12 normal; close and loose bores
also size, and `holes[i].fit` reports `'close' | 'normal' | 'loose'`).
Selection covers every similar hole (same
diameter, parallel axis), so a patterned hole is covered without naming the
pattern. The seat follows the family: flat-head cuts a 90° countersink to
the head diameter, cap heads cut nothing unless `seat: 'counterbore'`.
Through holes take the head at the end nearest `near` (or the larger Z);
`headAt` overrides. A blind hole takes `mode: 'screw'` and the longest
stocked length that fits; `mode: 'bolt'` requires a through bore.

Two bores need a second look:
- A bore that sits exactly on a larger thread's tap drill (ISO 2306:
  Ø2.5→M3, Ø3.3→M4, Ø4.2→M5, Ø5.0→M6, Ø6.8→M8) is reported on the hole as
  `pilotFor: 'M4'`. The detector cannot tell a tapped pilot from clearance,
  so check `pilotFor` before trusting the size.
- A coaxial larger bore that already reaches the mouth (a counterbore) is
  reported as `existingSeatMm`; `seat: 'auto'` then leaves the hole alone
  instead of cutting a second seat into it.

## Machining-fixture hardware — lib.part

The clamping kit for a T-slot machine table is reached through
`lib.part({ family, thread, lengthMm? })`, keyed by the thread the hardware
uses (M8 / M10 / M12). T-slot nuts follow the DIN 508 table and collar nuts
DIN 6331; strap clamps and step blocks have no DIN table and stay nominal kit
dimensions. Check the supplier drawing before ordering. Place the members
yourself with `translate` and the connectors below.

- `t-slot-nut` — T-slot nut (DIN 508): slot 10 / 12 / 14 mm for
  M8 / M10 / M12; heights 12 / 14 / 16 mm, head height 6 / 7 / 8 mm. Bore
  axis +Z, top face flush at z = 0, base below.
  Connectors: `mating-face` (wing tops), `top-face`, `thread-bore`.
- `clamping-stud` (needs `lengthMm`) — clamping stud (DIN 6379 form); stocked
  lengths 63 / 100 (M8), 80 / 125 (M10), 100 / 160 (M12). Connectors:
  `table-end`, `clamp-end`, `axis`.
- `flange-nut` — collar (flange) nut (DIN 6331 form) for the clamp top:
  across flats 13 / 16 / 18 mm, height 12 / 15 / 18 mm, collar
  18 / 22 / 25 mm.
  Connectors: `mating-face`, `top-face`, `inner-bore`.
- `strap-clamp` — strap clamp; the slot center is the origin and the nose
  points toward -X, so `slot-axis` is where the stud goes.
  Connectors: `nose-bearing`, `tail-bearing`, `slot-axis`, `top-face`.
- `step-block` — step block; treads rise along +X at 10 / 20 / 30 / 40 (M8),
  12 / 24 / 36 / 48 (M10), 15 / 30 / 45 / 60 (M12). Connectors:
  `base-face`, `step-1` … `step-4` on the treads.

## Pre-shipped connector convention

Every bundled record carries connector frames so the part participates in
assemblies without any `partRef.connector(...)` boilerplate. Naming follows
the @kc grammar (kebab, alpha-leading) so refs round-trip.

| Family                        | Connectors                                                  |
|-------------------------------|-------------------------------------------------------------|
| socket-head-cap-screw         | `head-bearing`, `thread-tip`, `head-top`                    |
| button-head-cap-screw         | `head-bearing`, `thread-tip`, `head-top`                    |
| flat-head-countersunk         | `mating-face`, `thread-tip`                                 |
| hex-head-bolt / hex-head-bolt-partial | `head-bearing`, `thread-tip`, `head-top`              |
| hex-nut / lock-nut            | `mating-face`, `top-face`, `inner-bore`                     |
| flat-washer / lock-washer     | `mating-face`, `top-face`, `inner-bore`                     |
| heat-set-insert               | `mating-face`, `top-face`, `inner-bore`                     |
| deep-groove-ball-bearing      | `inner-bore`, `outer-face`, `mating-face`, `top-face`       |
| linear-shaft                  | `end-a`, `end-b`, `axis`                                    |
| stepper-motor                 | `mounting-face`, `output-shaft`, `back-face`, `bolt-holes-1..4` |
| pin-header (2.54 / 1.27 mm)   | `mating-face`, `pin-1`                                      |
| jst-xh                        | `mating-face`, `back-face`                                  |

The `head-bearing` frame on a bolt points DOWN (-Z), so mating it against a
bracket's hole top face places the bolt with the shank sticking into the
hole — the canonical "bolt through bracket" configuration with no manual
flip.

## Mate API (v0.6) — 4-arg only

Canonical form is **`arm.mate(name, aRef, bRef, type, opts?)`** where
`aRef` / `bRef` are `'partName.connectorName'` strings and `type` is one of
`fastened` | `revolute` | `prismatic` | `cylindrical` | `planar` | `ball` |
`pin_slot`.

**Do not** use the retired 3-arg form `arm.mate(a, b, { kind })` — capture
rejects it. Catalog cookbooks and `kernelcad-assemblies` all use 4-arg.

## The universal `bolt-holes-N` auto-rule

Any `.hole(...)` or `.holes(...)` feature on an authored Shape receives
`bolt-holes-N` connector frames. Promotion puts those frames on the assembly
**part**, so `'bracket.bolt-holes-1'` resolves after `arm.part('bracket',
shapeWithHoles)`. A later `part.connector('bolt-holes-N', ...)` **replaces**
the promoted row (use it to pin a numeric origin, as cookbook
`nema-motor-mounting-plate` does). A second declare of a name you already
wrote throws `assembly.connector.duplicate-name`.

Numbering is deterministic across every authored hole in the part's ancestor
closure: feature creation order, then `(u, v)` within that feature. A later
`.hole()` continues the sequence; it does not reuse `bolt-holes-1`. A hole
on a boolean cutter is included. A `patternLinear` / `patternGrid` /
`patternCircular` does not mint a connector per copy — only the source hole
is numbered. The mate follows the hole after a param edit, including a
rotate, scale, reflect, or translate applied after the cut. Bundled catalog
parts already expose their own `bolt-holes-N` as numeric frames.

```typescript
const arm = assembly('arm');
const bracketShape = box(40, 20, 3).holes('top', {
  positions: [{ u: -10, v: 0 }, { u: 10, v: 0 }],
  diameter: 3.2,
  depth: 'through',
});
const bracket = arm.part('bracket', bracketShape);
// Replaces the promoted bolt-holes-1 frame with a numeric origin.
bracket.connector('bolt-holes-1', {
  type: 'frame',
  origin: { kind: 'vec3', value: [-10, 0, 1.5] },
});
const bolt = await lib.standard.boltSHCS({ thread: 'M3', lengthMm: 10 });
arm.part('bolt', bolt);
// Catalog bolt already has head-bearing on the part; plate side is manual.
arm.mate('bolt-1', 'bolt.head-bearing', 'bracket.bolt-holes-1', 'fastened');
return arm.model();
```

## `@kc[...]` ref form

Bundled connectors and the bracket-side auto-emitted ones expose the same
ref grammar as authored faces and edges:

```
@kc[bolt/connector/head-bearing]      // typed shortcut for bolt.head-bearing
@kc[bracket/connector/bolt-holes-1]   // typed shortcut for bracket.bolt-holes-1
```

Either form works as the source / target of `add_mate` and survives
`query({ mode: 'resolve' })`. The dot form is shorter for human-authored scripts;
the @kc form is canonical in MCP tool outputs and diagnostic payloads.
See `kernelcad-mcp` for the full grammar.

## Bundled-only by default

Bundled tier coverage (671 records on the seed catalog):

- M2–M20 socket head (ISO 4762) and M2–M20 hex head bolts (ISO 4017);
  M3–M12 flat head countersunk (ISO 10642:2004 Table 1 for dk, k, b, s and t;
  the library stocks M3–M12; ISO 10642:2026 covers M2–M20 and supplies the
  leading-zero class marking, not these dimensions); button head M3–M10 (ISO 7380).
- M3–M12 set screws (ISO 4026) and M3–M12 threaded rod (DIN 975, 250/1000 mm).
- M2–M20 hex nuts and flat washers (ISO 4032 / ISO 7089); lock nuts and lock
  washers M3–M12 (DIN 985 / DIN 127B).
- Stocked lengths are per thread, the standard's preferred series subset.
- M2.5 / M3 / M4 heat-set inserts (3.8 mm and 5.7 mm length).
- Deep-groove ball bearings 608 / 623 / 624 / 625 / 626 / 6800 / 688 / 6900.
- Linear shaft Ø3..Ø12 × 20..200 mm.
- Spur gears module 1 / 2, 12–40 teeth (20° pressure angle, bored Ø5 / Ø6).
- NEMA 8 / 11 / 14 / 17 / 23 stepper motor envelopes with auto-emitted
  4-bolt-hole connector frames at the standard bolt circle.
- 2.54 mm and 1.27 mm pin headers, 2–20 pins, straight and right-angle.
- JST-XH housings, 2 / 3 / 4 / 5 / 6 pin.
- Machining-fixture hardware M8 / M10 / M12: T-slot nuts (slot 10 / 12 /
  14 mm), clamping studs (63–160 mm), flange nuts, strap clamps (100 / 125 /
  160 mm) and step blocks (40 / 48 / 60 mm of treads), envelope solids with
  placement connectors (`lib.part` fixture families).

Bundled parts ship under kernelCAD's MIT license — see `record.license`.

## Remote tier — built-in public catalog (default)

When a query has no bundled match, discovery and fetch fall through to a
built-in public parts catalog automatically — this is how kernelCAD finds
off-the-shelf parts (motors, bearings, connectors, brackets) it does not bundle.
No configuration is required.

```typescript
// Falls through to the public catalog when not bundled — nothing to configure.
const matches = await lib.findPart('flanged linear bearing');
const bearing = await lib.fetchPart('linear-bearing-lmk10luu');
```

What kernelCAD adds on top of the raw catalog, so a *found* part is as usable as
a bundled one:

- **Byte integrity.** The STEP is downloaded to `~/.cache/kernelcad/parts/` and
  verified against the catalog's `sha256` before use.
- **Synthesized connectors.** Catalog STEP ships no connector frames, so they
  are derived from the geometry at fetch time: `mating-face` / `top-face` from
  the bounding box, `bolt-holes-N` from detected mounting holes (coaxial
  segments collapsed; deterministically numbered), and `bore` from a distinct
  central hole. The part participates in `add_mate` with no manual
  `partRef.connector(...)`. Oddly-shaped parts may still need a hand-authored
  frame — inspect the synthesized set before relying on it.
- **Provenance.** The default catalog is built from a license-clean mechanical
  parts library (CC-BY-3.0), so each record carries its own `license` (commonly
  `'CC-BY-3.0'`) plus `attribution`. Read `record.license` / `record.attribution`
  rather than assuming — a record's terms govern it. Keep the attribution when
  shipping a deliverable that embeds the geometry.

**Overriding or disabling the source:**

- Point at a different catalog (e.g. a self-hosted index serving the same
  `/v1/parts` schema) with `partsBaseUrl` per call or the
  `KERNELCAD_PARTS_BASE_URL` env var.
- Set `KERNELCAD_PARTS_BASE_URL=off` (or `none`) to disable the remote tier
  entirely; unmatched lookups then return `parts.fetch.remote-disabled` and you
  stay fully offline on the bundled seed.

Bytes returned from the remote tier are cached under
`~/.cache/kernelcad/parts/<sha256>.step` with sha256 verification at write
time, so a flaky upstream cannot poison the cache.

**Sandbox mode** (`--sandbox` / `KERNELCAD_SANDBOX=1`): the remote tier, the
`partsBaseUrl` argument and `fetch_part`'s `model.url` are refused with
`cli.sandbox-network-denied`. Use the bundled seed, or put the vendor STEP file
in the workspace and call `lib.fromSTEP('vendor/part.step')`. See
`docs/sandbox.md`.

## License and provenance

Every record carries `license` + optional `attribution`. The assembly's
provenance manifest records which parts came from where so downstream
review (CHANGELOG, license audit) has a single source of truth.

## Cookbook snippets

### M3 bolt through bracket (fastened mate)

```typescript
const arm = assembly('arm');
const bracketShape = box(40, 20, 3).holes('top', {
  positions: [{ u: -10, v: 0 }, { u: 10, v: 0 }],
  diameter: 3.2,
  depth: 'through',
});
const bracket = arm.part('bracket', bracketShape);
bracket.connector('bolt-holes-1', {
  type: 'frame',
  origin: { kind: 'vec3', value: [-10, 0, 1.5] },
});
const bolt = await lib.standard.boltSHCS({ thread: 'M3', lengthMm: 10 });
arm.part('bolt', bolt);
arm.mate('bolt-1', 'bolt.head-bearing', 'bracket.bolt-holes-1', 'fastened');
return arm.model();
```

### 608 bearing on an 8 mm shaft (cylindrical mate)

There is no `lib.standard.*` shortcut for linear shafts — fetch the catalog
record by id (`shaft-d<diameter>-l<length>`, Ø3..Ø12 × 20..200 mm). The
shaft's `axis` connector mates into the bearing's `inner-bore`. Catalog
parts already carry those connectors on the **part** — no manual frames.
Use the 4-arg mate (see cookbook `shaft-and-bearing-cylindrical-mate` for
the offline BREP stand-in when the catalog is absent).

```typescript
const arm = assembly('arm');
const shaft = await lib.fetchPart('shaft-d8-l50'); // Ø8 × 50 mm linear shaft
const bearing = await lib.standard.bearing608();   // Ø8 bore deep-groove bearing
arm.part('shaft', shaft);
arm.part('bearing', bearing);
arm.mate('seat', 'shaft.axis', 'bearing.inner-bore', 'cylindrical');
return arm.model();
```

### NEMA 17 mounted to a plate

Catalog `nema17` already exposes `bolt-holes-1..4` on the **motor part**.
Plate-side `.holes()` promotes `bolt-holes-N` onto the plate; the explicit
`plate.connector` calls replace those frames with numeric origins (cookbook
`nema-motor-mounting-plate`).

```typescript
const arm = assembly('arm');
const plateShape = box(80, 80, 5).holes('top', {
  positions: [
    { u: -15.5, v: -15.5 }, { u: 15.5, v: -15.5 },
    { u: -15.5, v: 15.5 },  { u: 15.5, v: 15.5 },
  ],
  diameter: 3.2,
  depth: 'through',
});
const plate = arm.part('plate', plateShape);
const offs = [[-15.5, -15.5], [15.5, -15.5], [-15.5, 15.5], [15.5, 15.5]] as const;
offs.forEach(([u, v], i) => {
  plate.connector(`bolt-holes-${i + 1}`, {
    type: 'frame',
    origin: { kind: 'vec3', value: [u, v, 2.5] },
  });
});
const motor = await lib.standard.nema17();
arm.part('motor', motor);
arm.mate('b1', 'motor.bolt-holes-1', 'plate.bolt-holes-1', 'fastened');
arm.mate('b2', 'motor.bolt-holes-2', 'plate.bolt-holes-2', 'fastened');
arm.mate('b3', 'motor.bolt-holes-3', 'plate.bolt-holes-3', 'fastened');
arm.mate('b4', 'motor.bolt-holes-4', 'plate.bolt-holes-4', 'fastened');
return arm.model();
```

## Diagnostic recovery map

| Code                              | When                                                                          | Recover by                                                                            |
|-----------------------------------|-------------------------------------------------------------------------------|---------------------------------------------------------------------------------------|
| `parts.input.id-or-query-required`| `find_part` / `fetch_part` called with no id and no query.                    | Pass `id` (known record) OR `query` (fuzzy).                                          |
| `parts.fetch.offline-and-uncached`| Remote needed, network unreachable, cache miss.                               | Call `find_part { source: 'local' }`; or restore network.                             |
| `parts.fetch.checksum-mismatch`   | Downloaded bytes sha256 ≠ record sha256.                                      | Bytes discarded; do not retry against the same endpoint without verifying upstream.   |
| `parts.fetch.checksum-drift`      | Cached bytes still match; remote now reports a different sha256.              | Re-fetch with `--refresh-parts-cache` to opt in to the new bytes.                     |
| `parts.fetch.api-error`           | Remote returned non-2xx or network failed.                                    | Retry later, check `partsBaseUrl` reachability, or fall back to `source: 'local'`.    |
| `parts.fetch.remote-disabled`     | A tool needed remote, but no `partsBaseUrl` (arg or env) was set.             | Pass `partsBaseUrl`, set `KERNELCAD_PARTS_BASE_URL`, or stick to bundled ids.         |

### Verify catalog parts against declared intent

After placing purchased components, declare the interface they must keep with
`require()` (for example `require('servo-clearance', clearance(servo, bracket).gte(0.2))`
or `require('boss-concentric', concentric(faces(boss), faces(bearing)).within(0.05))`).
The evaluation result's `requirements` ledger reports measured / limit / margin
for each entry and carries the S1 fingerprints of the selections, so a failing
interface names the parts rather than only the model. Catalog geometry does not
need to be re-measured by hand.

### Verify installed catalog screws

For a placed catalog screw use `verify({ check: 'fastener-installation', file,
fasteners: [{ part: 'screw', against: ['washer', 'plate'], engagementPart: 'nut',
minEngagementMm: 2, maxProtrusionMm: 1 }] })`. The names are assembly instances,
not catalog ids. The verifier uses retained hash-bound catalog interfaces and
actual BREP geometry/world poses. Locally imported catalog sidecars qualify only
when the imported STEP bytes match the catalog hash and sidecar identity validates.

Flat annular-bearing screws and full open cylindrical bores are supported;
unsupported heads, manual primitives/metadata, blind or ambiguous bores and failed
probes are unknown. Empty stations produce `no-coverage`, never a passing audit.
Measured axial engagement and protrusion meet user-declared geometric limits;
simplified catalog threads cannot prove thread contact, strength, torque or preload.
