# kernelCAD authoring reference — API surface

Every top-level function, Shape / Sketch / PathBuilder method, selector algebra, 2D text, constrained sketches, and face labels.

## API Surface

### Before you say "kernelCAD can't make that"

NEVER tell a user a shape is impossible, or that it needs other software, without first calling `lookup_api` and `lookup_cookbook`. kernelCAD does NURBS freeform surfacing — lofts, sweeps, boundary-fill patches, G2 Hermite blends, and variable-section sweeps — so organic forms (body shells, panels, fairings, ergonomic curves, bottles, horns) ARE in scope. Its two real limits, state them precisely and do not overgeneralize past them:
- It is a **solid/NURBS** kernel, not a **polygon/subdivision sculptor** (Blender/Maya).
- Its viewer renders clean CAD, not **photoreal** images — for a photoreal hero shot, export STEP/GLB and finish in a render tool.

For an **organic** vehicle / fairing body, reach for `automotive-body-envelope` (`lookup_cookbook("automotive body envelope")`) — spline/rail loft or surfaceFromCurves + sew + thicken; glass/aero as separate parts. Reserve `loft-body-shell-from-profiles` (`lookup_cookbook("loft a stylized body shell")`) for stylized / mechanism-demo shells only.

### Top-level functions

```typescript
// Editable symbolic parameters. Returned value is a ParamRef accepted anywhere
// the API expects an editable number or boolean. Edit the param() default
// post-build with set_param via MCP / session.params.update in runtime code.
// Preview a change without writing it: set_param({ code, param_name,
// new_value, preview: true }) returns the diff_geometry summary plus the
// requirements-ledger diff and S1 selector re-binds.
param<T extends number | boolean>(name: string, defaultValue: T, opts?: {
  min?: number;
  max?: number;
  description?: string;
}): ParamRef<T>;
// ParamRef arithmetic uses methods, never JS operators (`+ - * /` throw):
//   const w = param('w', 60), t = param('t', 2);
//   box(w.add(5), w.subtract(t).multiply(2), w.divide(4));
//   // also .negate(), .min(n), .max(n), .abs(), .clamp(lo, hi)
// Hex default ('#rrggbb') = colour param with a picker; pass the ref to
// .color(c) / .finish(t, { color: c }): param('BodyColor', '#3366cc')

params({ width: 60, addCablePort: true }): {
  width: ParamRef<number>;
  addCablePort: ParamRef<boolean>;
};

// Primitives. Each returns a Shape.
// box: default corner-origin, spans [0,x]×[0,y]×[0,z]. centered=true centres ALL
// THREE axes (Z spans -z/2..+z/2) — unlike cylinder, whose bottom stays on z = 0.
// Cavity from z = floor in a corner-origin base:
//   base.subtract(box(x - 2*wall, y - 2*wall, z, true).translate(x/2, y/2, floor + z/2))
box(x: number, y: number, z: number, centered?: boolean, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery> }): Shape;
// cylinder: centred on the Z axis in X/Y, bottom on z = 0 (spans 0..h). No centered flag.
cylinder(h: number, r: number, segments?: number, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery> }): Shape;
sphere(r: number): Shape;  // centred on the origin; faceLabels NOT accepted — sphere has no canonical faces

// Extrusion helpers — profile defined inline, extruded along Z. All four
// accept opts.twistAngle (deg; number or ParamRef): the profile rotates about
// the profile origin through the sweep. Unknown option keys throw
// feature.invalid-args.
extrudeRect(w: number, h: number, height: number, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery>; twistAngle?: Editable<number> }): Shape;
extrudeCircle(r: number, height: number, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery>; twistAngle?: Editable<number> }): Shape;
extrudePolygon(points: Array<[Editable<number>, Editable<number>]>, depth: Editable<number>, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery>; twistAngle?: Editable<number> }): Shape;
extrudeRoundedRect(width: number, height: number, radius: number, depth: number, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery>; twistAngle?: Editable<number>; axis?: 'x' | 'y' | 'z' }): Shape;
// axis defaults to 'z' (profile in XY, sweep +Z). 'x': width on Y / height on Z,
// sweep +X. 'y': width on X / height on Z, sweep +Y.

// 2D polygon + mask-prism helpers. Since the examples hand-roll these, use the
// built-ins: filletPolygon rounds any closed polygon (CW/CCW, convex/reflex),
// then feed the points to extrudePolygon or a prism helper.
filletPolygon(points: [number, number][], radius: number, opts?: { segments?: number }): [number, number][];
prismSide(points: [number, number][], halfY?: number): Shape;        // points (s, z), spans Y -halfY..+halfY (default 1200)
prismSideY(points: [number, number][], y0: number, y1: number): Shape; // points (s, z), spans y0..y1
prismFront(points: [number, number][], x0: number, x1: number): Shape; // points (Y, Z), spans x0..x1
prismPlan(points: [number, number][], z0: number, z1: number): Shape;  // points (X, Y), spans z0..z1

// Upright rib from an open XY centerline. The centerline is offset by half the
// thickness on each side, extruded along +Z, then fused with the supplied base.
// `startZ` is the rib bottom (default 0); make it overlap the base for a valid union.
// Supports straight or non-self-intersecting open polylines. Sharp bends that
// require a miter longer than 8 × half-thickness are rejected. Unknown option
// keys (for example `z` for startZ) throw feature.invalid-args.
rib(base: Shape, centerline: [number, number][], opts: {
  thickness: number;
  height: number;
  startZ?: number;
}): Shape;
// Example: a 2 mm wall rising from a 40 × 30 × 10 plate. The 0.1 mm overlap
// fuses the rib to the base instead of relying on tangent faces.
const plate = box(40, 30, 10);
return rib(plate, [[5, 15], [35, 15]], { thickness: 2, height: 20, startZ: 9.9 });

// Structural weldment primitives: standard profiles, auto-trimmed frames with
// cut lists, and 3D corner gusset plates.
// Profiles:
//   { kind: 'square-tube', size, wall }
//   { kind: 'rect-tube', width, height, wall }
//   { kind: 'round-tube', outerDiameter, wall }
//   { kind: 'angle', legA, legB, thickness }
//   { kind: 'c-channel', width, height, thickness }
//   { kind: 'flat-bar', width, thickness }
structuralMember(from: [number, number, number], to: [number, number, number], opts: {
  profile: StructuralProfile;
  up?: [number, number, number];
  startTrimPlane?: { point: [number, number, number]; normal: [number, number, number] };
  endTrimPlane?: { point: [number, number, number]; normal: [number, number, number] };
  extendStart?: number;
  extendEnd?: number;
}): Shape;

weldmentFrame(members: {
  from: [number, number, number];
  to: [number, number, number];
  profile: StructuralProfile;
  up?: [number, number, number];
  trim?: 'miter' | 'butt' | 'none';
  label?: string;
}[], opts?: {
  cornerTrim?: 'miter' | 'butt' | 'none';
  fuse?: boolean;
}): { members: Shape[]; cutList: WeldmentCutItem[]; combined: Shape };

gusset(corner: [number, number, number], dirA: [number, number, number], dirB: [number, number, number], opts: {
  legA: number;
  legB: number;
  thickness: number;
  cornerRelief?: number;
  tipChamfer?: number;
  offset?: number;
}): Shape;

// Path builder — chain moveTo / lineTo / arcs / .close() to get a Sketch. For
// revolved geometry (washers, donut bodies, mug profiles, etc.) build a profile
// via path() and call .revolve() on the resulting Sketch.
path(): PathBuilder;

// Boolean union of two or more shapes (top-level alternative to .union()).
union(...shapes: Shape[]): Shape;

// Inspectable mechanical assembly intent. Captures parts and joints as records.
// Call .model() to return one fused/exportable Shape of all placed parts.
assembly(name?: string): Assembly;
// `arm.solvedModel(poses, { ignore: [['a', 'b']] })` exempts that symmetric
// pair from overlap and rest-interpenetration diagnostics at the returned pose.
// Mate-gap, joint-continuity and sampled joint-travel checks remain active.

// External spur pair. Centre distance defaults to (m1·z1 + m2·z2)/2. `ratio`
// is ω_driven/ω_driver and must be negative. The driven gear is turned so a
// tooth space faces the driver. The assembly has revolute mates, a couple at
// −z1/z2, and a gear-pair transmission. Default teeth are the involute from
// spurGear. `await pair.toothInterference({ cycleSamples })` reports exact
// BREP distance and common volume over sampled poses, refines beside the
// minimum, and measures pitch-circle backlash. interferenceVolumeFloorMm3
// is 0.001 mm³, a fixed absolute volume for every module and face width.
// Overlap volume is the transverse area times the face width, and similar
// teeth grow that area with the square of the module, so the same floor is
// a larger share of a tooth on a fine module and a smaller share on a coarse
// module or a wide face. A common volume strictly above that floor sets
// anyInterference and sets minClearanceMm to 0. A smaller positive volume
// does not. Zero-volume contact (common volume 0 and distance 0) sets
// minClearanceMm to 0 while anyInterference stays false. anyInterference
// and minClearanceMm aggregate those poses only
// — they do not prove the gaps between samples. Geometry only, not strength. `await pair.withGeneratingCut({
// samples })` is opt-in: a discrete union of the driver over one tooth,
// repeated at tooth pitch. Its scallopMm is a chordal sagitta bound, not a
// continuous generating cut. Example: examples/cookbook-parity/involute-spur-gear-pair.kcad.ts
spurGearPair({
  module, teeth, drivenTeeth?, ratio?, drivenModule?, pressureAngle?, faceWidth,
  backlash?, phase?, centerDistance?, driverBore?, drivenBore?, name?,
}): SpurGearPair;

// Helix rail for Sketch.sweep. radius / pitch / turns / startAngle accept
// Editable<number>; the rail remembers them, so a sweep along it follows param
// changes and sweep(rail, { spine: 'helix' }) can build the exact helix.
// axis is upper-case 'X' | 'Y' | 'Z'; any other key (there is no handedness
// option) throws feature.invalid-args.
helix({ radius, pitch, turns, axis?, pointsPerTurn?, startAngle? }): [number, number, number][];

// ISO metric threads (see "Threads" below). isoThread('M6') -> { spec: 'M6x1',
// diameter, pitch, minorDiameter, tapDrill, ... }; 'M6x0.75' / 'M70x4' set the pitch.
isoThread(spec: string): IsoThreadInfo;
// The other direction: a diameter in mm -> the coarse designation.
// 12 -> M12x1.75. kind 'tap_drill' matches D-P (5 -> M6). kind 'auto' tries
// nominal within 0.05 mm, then tap drill within 0.1 mm, and refuses a
// clearance bore. hole({ diameter: 12, thread: true }) records the same pitch.
metricThreadFromDiameter(diameterMm: number, opts?: { kind?: 'nominal' | 'tap_drill' | 'auto', toleranceMm?: number }): IsoThreadInfo;
// Real external thread along +Z, z = 0..length, ONE sweep (M6 x 20 ~2-3 s).
threadedRod({ spec, length, chamfer?: boolean | number, cosmetic?: boolean, clearance? }): Shape;
// 3D Bezier curve (3 points = quadratic, 4 = cubic) -> Curve3D.
bezier(points: [number, number, number][]): Curve3D;

// Edge selection — lowers the shape lazily (awaitable).
// selectEdges returns a ShapeList: still an EdgeSegment[] (fillet/chamfer accept
// it directly), plus the selector algebra described under "Selector algebra" below.
selectEdges(shape: Shape, query?: EdgeQuery): Promise<ShapeList<EdgeSegment>>;
// EdgeQuery keys: atZ / atX / atY (edge midpoint height), near (sort by distance), within (region),
// parallel / perpendicular (edge direction: { parallel: 'Z' } is every vertical edge), ofCurveType,
// convex / concave / minAngle / maxAngle (dihedral), and ofFace: the edges that border the faces a
// FaceQuery matches — { ofFace: { byNormal: 'Z', extreme: 'Z' } } is the edges of the highest face.
// FaceQuery keys add byNormal, parallelTo, inPlane, ofSurfaceType, containsPoint, minArea / maxArea,
// boundingBoxIn and extreme: of the faces that match the other keys, keep the one(s) furthest along a
// direction ('Z' highest, '-X' furthest toward -X). param() values work inside a query like numbers.
selectEdge(shape: Shape, query: EdgeQuery): Promise<EdgeSegment>;  // throws if zero or multiple match

// Selector algebra — wrap ANY array of topology query results (face summaries,
// q.face(...).evaluate(scene) results, a hand-built list) so the sort/group/filter
// methods apply. selectEdges already returns one.
select<T>(items: Iterable<T>): ShapeList<T>;

// Parts library — geometry import. Every from* call resolves the path relative
// to the calling .kcad.ts file (absolute paths also accepted) and returns the
// standard capture-proxy Shape — composes with translate/rotate/color and
// arm.part(...) like any primitive.

// STEP — the default for vendor catalog components.
// Length units (mm, inch, metre) come back in millimetres.
// SolidWorks .sldprt uses the native CAD path below; .sldasm and other
// native formats are refused. opts.solid picks one body (zero-based) from a
// multi-body file.
lib.fromSTEP(path: string, opts?: { solid?: number }): Promise<Shape>;

// Native SolidWorks part — local cadmpeg 0.6.12+ converts to STEP, then the
// ordinary exact B-rep reader validates the result. Geometry only: no source
// feature history, PMI or assembly relations. No mesh fallback.
lib.fromNativeCAD(path: string, opts?: { solid?: number }): Promise<Shape>;

// Native BREP — lossless (exact analytic surfaces and full topology, no
// schema translation, no tessellation). Every downstream op is valid on the
// result. Use STEP to interchange with other CAD systems.
lib.fromBREP(path: string): Promise<Shape>;

// STL (ASCII or binary) — THIS IS A MESH, NOT ANALYTIC B-REP. Triangles are
// sewn back into topology and promoted to a solid when they close, so
// booleans / volume / mass properties / bbox / export all work. But the faces
// stay planar facets: a hole that was a cylinder in the source CAD is now a
// fan of quads, so fillet/chamfer on a "curved" edge, canonical face refs and
// hole detection will NOT behave as they do on STEP/BREP input. Prefer
// fromSTEP/fromBREP whenever the source is available.
// A non-watertight mesh is REFUSED by default rather than silently returned as
// an open shell whose volume and booleans would be meaningless.
// Separate closed bodies import as a compound of solids. A sealed void (an
// inward-facing shell inside an outward-facing one) stays a void of that solid,
// so a cut through a hollow part removes wall material only.
lib.fromSTL(path: string, opts?: {
  tolerance?: number;     // vertex-merge distance, mm (default 1e-6); raise for
                          // third-party meshes with non-bit-identical vertices
  allowOpen?: boolean;    // accept a non-watertight mesh as an open shell
  maxTriangles?: number;  // cost cap (default 200000; import is ~0.45 ms/triangle)
}): Promise<Shape>;

// Core 3MF triangle mesh objects, including nested component instances made
// from mesh leaves — imported as separate validated faceted B-rep solids.
// Applies standard component/build-item transforms and converts the declared
// model unit to mm. Production-extension (p:path) components in other model
// parts, as Bambu Studio and OrcaSlicer projects write them, are resolved.
// Faces remain planar facets; analytic surfaces and feature history are not
// present. Other required extensions, non-mesh resources, open meshes and
// non-manifold meshes are refused. Inward-facing shells may be retained as
// sealed voids when strict bounds nesting and a point-in-shell test identify
// an outward host and the resulting B-rep passes OCCT validity checks.
// Shell-to-shell triangle intersections are not separately tested. Touching
// or overlapping outer bounds and nested void bounds are refused.
lib.from3MF(path: string, opts?: {
  tolerance?: number;     // vertex-merge distance, mm (default 1e-6)
  maxTriangles?: number;  // import cost cap (default 200000)
}): Promise<Shape>;

// Wavefront OBJ polygon mesh -> validated faceted B-rep solids. OBJ has no
// unit: coordinates are read as mm (scale the result for other units).
// Polygon faces are ear-clipped in their own plane, so a non-convex n-gon
// cap keeps its shape; non-planar and self-intersecting polygons are refused.
// vt / vn / o / g / s / usemtl / mtllib are ignored. Point, line and
// free-form curve or surface statements are refused. Open, non-manifold and
// inward-facing meshes are refused; separate shells and sealed voids follow
// the from3MF rules. metadata.triangleCount counts triangles after
// triangulation; metadata.faceCount counts the file's polygon faces.
lib.fromOBJ(path: string, opts?: {
  tolerance?: number;     // vertex-merge distance, mm (default 1e-6)
  maxTriangles?: number;  // triangles after triangulation (default 200000)
  allowOpen?: boolean;    // sew a mesh with boundary edges into an open shell (isSolid false)
}): Promise<Shape>;

// ASCII or binary (little- or big-endian) PLY polygon mesh -> validated faceted B-rep
// solids. PLY has no standard length unit here; coordinates are read as mm.
// Planar simple polygons are ear-clipped, including non-convex caps. Scalar
// vertex/face attributes (colours, normals, material ids) and a face texcoord
// list with two values per vertex are ignored. Textures are not retained. Other
// elements, such as Blender loose-edge records, are read and discarded; faces use
// a vertex_indices or vertex_index list. Non-planar/self-intersecting polygons,
// open, non-manifold or inward-facing meshes fail.
// metadata.triangleCount counts triangles after triangulation;
// metadata.faceCount counts the source polygon faces.
lib.fromPLY(path: string, opts?: {
  tolerance?: number;     // vertex-merge tolerance, mm (default 1e-6)
  maxTriangles?: number;  // triangles after triangulation (default 200000)
  allowOpen?: boolean;    // sew a mesh with boundary edges into an open shell (isSolid false)
}): Promise<Shape>;

// ASCII or binary DXF 2D profiles — returns Sketch[] ordered by descending enclosed
// area so the caller can choose which regions are outlines, holes or parts.
// Imports model-space profiles and skips paper-space layout entities, including
// sheet borders and title blocks. Place the desired profile in model space.
// LINE / ARC / CIRCLE / planar ELLIPSE / LWPOLYLINE / POLYLINE and closed,
// planar DXF HATCH boundaries (polyline paths, or edge paths of line,
// circular-arc, elliptic-arc and spline edges) are supported. A multi-path
// HATCH returns each filled area as one sketch with its inner paths as holes.
// An omitted HATCH spline control-point weight defaults to 1.
// Partial elliptic HATCH arcs with off-axis endpoints are resolved by
// boundary closure. Ambiguous arcs, fit-point-only spline edges, crossing
// and out-of-plane hatches are refused. Pattern styling is ignored.
// Full ellipses use four exact rational NURBS segments; partial elliptical arcs
// retain exact rational NURBS geometry and can join other profile edges.
// Continuous, planar XY SPLINE entities retain their control points, knots and
// rational weights; periodic and unclamped knot vectors are clamped by exact
// knot insertion. A cubic SPLINE with fit points only is interpolated through
// its fit points and end tangents (chord-length parameters); a closed one
// without end tangents becomes a smooth (C2) periodic cubic. Nonplanar
// ellipses, non-cubic fit-point-only, discontinuous and nonplanar SPLINE, and
// closed SPLINE whose control net does not wrap, fail with a named diagnostic.
// INSERT block references (nested, MINSERT grids) are placed with their base
// point, insertion point, rotation and scale; an arc under a non-uniform
// block scale becomes an exact rational elliptical arc. External-reference
// blocks fail with a named diagnostic.
// ARC, CIRCLE, LWPOLYLINE, 2D POLYLINE and zero-elevation HATCH with extrusion
// direction (0, 0, -1) negate object X to obtain world X. Directions off Z fail.
// Straight 3D POLYLINE vertices must all lie at Z = 0 in model space or in
// the block definition. A flat INSERT places the block vertices in world XY.
// Each flat, zero-thickness DXF SOLID is a triangular or quadrilateral
// profile. The extrusion direction may be +Z or -Z.
const profiles: Sketch[] = await lib.fromDXF('plate.dxf', { units: 'mm' });
const [outline, ...holes] = profiles;
let plate = outline.extrude(3);
for (const hole of holes) plate = plate.subtract(hole.extrude(3));

// Full-detail, display-only mesh import. This skips BRep sewing and does not simplify.
// Rigid transforms, assembly placement and finish/color are supported; solid
// operations and topology queries are not.
lib.meshFromSTL(path: string): Promise<Shape>;

// Full-detail, display-only STL import (no BRep sewing or simplification).
// Rigid transforms, assembly placement, finish and color are supported.
lib.meshFromSTL(path: string): Promise<Shape>;

// Composite GLB import as a display-only body with material groups intact.
// Node transforms are flattened, glTF Y-up becomes kernelCAD Z-up, and each
// primitive keeps its PBR material, UVs and vertex colours (PCB assemblies
// keep solder mask, copper, gold pads and component bodies). Units come from
// asset.extras.kernelcad.units, else a pre-0.17 kernelCAD export keeps its raw
// millimetres, else the glTF metre default; override with opts. The decision
// is recorded on the shape metadata as units, unitScale and unitSource
// ('option' | 'extras' | 'legacy-kernelcad' | 'gltf-default').
// No BRep: booleans, volume, face queries and solid export are unavailable.
lib.meshFromGLB(path: string, opts?: {
  units?: 'auto' | 'mm' | 'm';   // default 'auto'
  upAxis?: 'y' | 'z';            // default 'y' (glTF Y-up)
}): Promise<Shape>;

// Reference-image overlay — virtual node (no solid). The renderer draws
// the image on the chosen plane for tracing or design review. Path resolved
// relative to the calling .kcad.ts file. Supported formats: .png .jpg .jpeg .webp.
// Validation errors (missing file, bad format, invalid plane) are pushed as
// diagnostics on the returned handle rather than thrown.
referenceImage(path: string, opts: {
  plane: 'xy' | 'xz' | 'yz' | { plane: 'xy' | 'xz' | 'yz'; offset?: number };
  anchor?: 'origin' | [number, number, number];  // default 'origin'
  scale?: 'fit-bbox' | number | { width?: number; height?: number };  // default 'fit-bbox'
  opacity?: number;   // [0, 1], default 0.5
  flipU?: boolean;    // default false
  flipV?: boolean;    // default false
}): ReferenceImageHandle;

// HDRI / image-based lighting for the rendered scene (W2). Pass either a
// built-in `preset` key or a custom .hdr `url` (mutually exclusive).
// `intensity` (default 1.0; clamped to (0, 100]) scales envMapIntensity on
// every PBR material; `rotation` (degrees, default 0) rotates the env map
// around the world Y axis. Virtual record — display only.
// Default behavior (script never calls this) is the existing three-light
// rig. Multiple calls register multiple records; the renderer applies the
// last one.
setRenderEnvironment(spec: {
  preset?: 'studio' | 'softbox' | 'neutral' | 'outdoor' | 'warehouse';
  url?: string;
  intensity?: number;  // (0, 100], default 1.0
  rotation?: number;   // degrees around Y, default 0
}): RenderEnvironmentHandle;

// Override the camera look-at target for `setRenderPose` and headless
// engineering renders. Default is the bbox centroid; that auto-fit skews
// when a build has tall asymmetric features (pocket-watch with pendant +
// bail above origin, scope with offset eyepiece, lamp with tall shaft).
// Pass an explicit (x, y, z) in the script's world frame to re-aim the
// camera; the renderer translates it into its recentered scene frame
// automatically. Virtual record — display only. Multiple
// calls register multiple records; the renderer applies the last one.
setCameraTarget(x: number, y: number, z: number): CameraTargetHandle;

// Override the camera framing distance (mm from target). Convenience wrap
// over setCameraTarget's optional `distance` field — inherits the most
// recent target (or world origin when no setCameraTarget call has
// happened) and pins the camera at the supplied distance along the pose
// direction. Use when the auto-fit extents-projection reads too tight or
// too loose at the chosen pose / aspect.
setCameraDistance(distance: number): CameraTargetHandle;

// Declare an animation timeline for offline kinematic-motion MP4 capture.
// Two author-surface forms — both normalize to the same stored track shape,
// captured by `kernelcad animate` / the `capture_animation` MCP tool (full
// authoring contract in the "Animation timelines" section below):
//
//   1. Legacy sweep — ONE previously-declared `param()` swept linearly from
//      `from` to `to` over `durationMs` ms (normalizes to a two-key linear
//      track):
animationView(spec: {
  param: string;
  from: number;
  to: number;
  durationMs: number;
  fps?: number;          // default 30
}): AnimationViewHandle;

//   2. Keyframe tracks — several params on one shared timeline. Each track
//      animates one `param()` through `{ atMs, value, ease? }` keys. `ease`
//      applies to the segment ENDING at that key (default 'linear'); the
//      value HOLDS before the first key and after the last (clamp). Total
//      duration is the max `atMs` across all tracks.
animationView(spec: {
  name?: string;         // optional human label, e.g. 'dispense cycle'
  tracks: Array<{
    param: string;       // a NUMERIC param() declared earlier; one track per param
    keys: Array<{
      atMs: number;      // >= 0, finite, unique within the track
      value: number;     // clamped to the param's declared min/max (warn on clamp)
      ease?: 'linear' | 'step' | 'easeIn' | 'easeOut' | 'easeInOut';  // default 'linear'
    }>;
  }>;
  fps?: number;          // default 30
}): AnimationViewHandle;
//   3. Appearance tracks — a track may name a rendered object instead of a
//      param and key its colour. Same atMs / ease / hold rules; each 8-bit
//      sRGB component interpolates through the ease and rounds. Mix freely
//      with param tracks, or use appearance tracks alone on a static model
//      (capture then never re-solves the model and loads meshes once).
//        { target: 'part-a', channel: 'emissive', keys: [
//            { atMs: 0, value: '#000000' }, { atMs: 150, value: '#2bff88', ease: 'easeOut' } ] }
//      `target` uses the render --focus/--hide name rules (feature id,
//      assembly part name, display name; case-insensitive; * ? wildcards).
//      `channel` is 'color' (base colour) or 'emissive' (self-lit; '#000000'
//      = off). Values are '#rgb' / '#rrggbb'. A bad channel / colour / empty
//      target throws `animation.keys.invalid`; two tracks on one target and
//      channel throw `animation.track.duplicate-param`; a target that matches
//      no rendered object refuses capture with `animation.target.unknown`.
//      Example: examples/animation/led-strip-chase.kcad.ts.
// Virtual record — display only. Every animated param MUST be declared
// NUMERIC by a prior param() call; undeclared/non-numeric params, two tracks
// on the same param, and malformed keys (empty tracks/keys, non-finite or
// negative atMs, duplicate atMs, unknown ease) THROW KernelError
// (`animation.param.unknown` / `animation.track.duplicate-param` /
// `animation.keys.invalid`). Out-of-range key values clamp to the param
// boundary with an `animation.value.clamped` warn. Multiple animationView()
// calls register multiple records; capture uses the LAST one and the later
// record carries an `animation.view.shadowed` warn naming the shadowed ids.

// Declare printability (design-for-manufacture) gates for the model.
// Declaration-only: registers a virtual record (display only);
// enforcement runs on every `evaluate` / `evaluate_script` once a dfmSpec
// record is present. At least one of minWall / minClearance / channels is
// required. Malformed declarations THROW KernelError
// (`feature.invalid-args`) rather than stashing diagnostics — dfmSpec is
// an enforcement gate, and a silently-disabled gate is worse than a build
// failure. Multiple calls register multiple records; the last one wins
// (same convention as setRenderEnvironment). Full semantics: see the
// "DFM gates (print readiness)" section below.
dfmSpec(spec: {
  minWall?: number;       // mm — min printed wall thickness per non-excluded part
  minClearance?: number;  // mm — min distance between distinct parts
  includeArticulatedMates?: boolean; // also measure non-fastened mates at rest; requires minClearance
  ignore?: [string, string][];  // part-name pairs exempt from clearance (design-intent contacts)
  exclude?: string[];     // non-printed parts (vendor STEP, electronics); trailing-'*' glob per entry
  channels?: Array<{
    part: string;         // owning part name (single-shape scripts: 'shape')
    name: string;         // author-facing label, echoed in diagnostics
    openings: number;     // expected count of distinct mouth openings to the outside
    sealed?: boolean;     // intentionally sealed internal void (openings must be 0)
  }>;
}): DfmSpecHandle;
```

`require(name, predicate)` declares a named, kernel-measured requirement. It
reports into the `requirements` block every `evaluate` / `evaluate_script`
returns, alongside `dfmSpec`, gated `feaStudy.minSafetyFactor` and mechanical
intent. Entries carry `status` (`pass` / `fail` / `not-evaluated`), `measured`,
`limit`, `margin` and the selections with S1 fingerprints.

```typescript
require('bolt-clearance', clearance(bracket, housing).gte(1.0));
require('hole-count', count(faces(plate, { ofSurfaceType: 'CYLINDER' })).eq(4));
require('envelope', bbox(body).within({ x: [39, 41], y: [29, 31], z: [9, 11] }));
require('volume-band', volume(body).between(1200, 1800));
require('mass-budget', mass(body).atDensity(2700).lte(0.25));
require('top-level', angle(faces(body, { byNormal: 'Z' }), faces(body, { byNormal: 'Z' })).lte(1));
```

Predicates: `clearance`, `distance`, `mass`, `volume`, `bbox`,
`centerOfMass`, `count`, `innerLoops`, `angle`, `concentric`, `coplanar`.
Comparisons: `.gte`, `.lte`, `.eq`, `.between(lo, hi)`, `.in([lo, hi])`,
`.within(bands | tolerance)`. A selection is a `Shape`, `faces(shape, query?)`,
`edges(shape, query?)`, or a resolved entity list with `@kc[...]` refs.
Numeric `.gte`, `.lte` and `.eq` bounds may use a numeric `ParamRef`; the
current value is resolved for every evaluation and reported in the ledger:

```typescript
const minGap = param('minGap', 0.5, { min: 0, max: 3 });
require('pcb-clearance', clearance(pcb, enclosure).gte(minGap));
```

Call-time external specs use `verify({ requirements: [...] })` and are tagged
`source: 'external'`; they are never persisted.

### Selector algebra (ShapeList)

`EdgeQuery` / `FaceQuery` are flat predicate bags: they answer *"which entities
match these constraints?"*. They cannot answer *"the highest three faces"*,
*"the largest bore"*, or *"one group per Z level"*. `ShapeList` is the other
half — sort / group / filter over results the kernel has ALREADY resolved.

Compose the two, don't substitute one for the other: let the declarative query
filter in the kernel first, then rank or bucket the resolved list in TypeScript.

```typescript
// selectEdges returns a ShapeList; select(...) wraps any other result array.
const edges = await selectEdges(body, { convex: true });

edges.sortBy('Z').last                       // topmost edge
edges.sortBy('Z', { descending: true }).take(3)   // highest three
edges.filterBy('CIRCLE').sortBy('radius').last    // largest circular edge
edges.filterBy('Z')                          // edges running parallel to +Z
edges.filterByPosition('Z', 8, 10)           // edges in the top 2 mm slab
edges.sortByDistance([0, 0, 20]).first       // nearest to a point
edges.filterBy((e) => e.length > 5)          // arbitrary predicate

const levels = edges.groupBy('Z', { tolerance: 0.01 });  // one group per Z level
levels.length; levels.keys;                  // 3, [0, 5, 10]
levels.at(-1);                               // top level (ShapeList)
levels.byKey(10);                            // same group, looked up by value
```

Contracts worth knowing:

- **Immutable.** Every method returns a NEW list; nothing sorts in place.
- **Identity survives.** The algebra reorders the SAME descriptor objects — it
  never re-derives one — so `EdgeSegment.id` and the `@kc[...]` ref
  handle on a `ResolvedEntity` are intact after any sort or group.
- **Float-noise tolerant.** Both `sortBy` and `groupBy` compare on a quantized
  metric (1e-6 by default, or an explicit `tolerance` in mm) with the incoming
  position as tiebreak, so kernel noise cannot flip an order or split one Z
  level into two groups. `byKey` quantizes the request identically.
- **It is still an array.** `ShapeList` extends `Array`, so `.length`,
  indexing, spread, `for..of` and `.map` / `.filter` all work, and a
  `ShapeList<EdgeSegment>` passes straight into `fillet` / `chamfer`.
- **`radius` is CIRCLE-only.** `sortBy('radius')` needs `EdgeSegment.radius`,
  which is populated for `curveType === 'CIRCLE'` and deliberately absent
  otherwise; asking for it elsewhere throws rather than approximating.

### Shape methods (chainable)

Transforms (`translate`, `rotate*`, `scale`, `reflect`, `transform`, `alongAxis`,
`color`) return a NEW `Shape` and leave the receiver unchanged, so one prototype
can be placed many times: `const left = wheel.translate(-30, 0, 0)` and
`const right = wheel.translate(30, 0, 0)` are two wheels, and `wheel` stays at
the origin. Always use the returned value — `const moved = part.translate(…)`.
A transform called as a bare statement (`part.translate(…);`) has its result
discarded; for old scripts the runtime applies it to `part` anyway and emits a
`script.discarded-transform` warning. `const other = shape` is still the same
shape, not a copy.

```typescript
// Transforms (return a new Shape; the receiver is unchanged; chain freely):
.translate(x: Editable<number>, y: Editable<number>, z: Editable<number>): Shape  // or one [x, y, z] array: .translate([x, y, z])
.rotate(
  axis: [Editable<number>, Editable<number>, Editable<number>],
  degrees: Editable<number>,
  pivot?: [Editable<number>, Editable<number>, Editable<number>],
): Shape
// Cardinal-axis aliases for .rotate — prefer these for the common cases:
.rotateX(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]): Shape  // .rotate([1, 0, 0], ...)
.rotateY(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]): Shape  // .rotate([0, 1, 0], ...)
.rotateZ(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]): Shape  // .rotate([0, 0, 1], ...)
// Uniform or per-axis Vec3 (non-uniform sx/sy/sz); each factor can be a number
// or a numeric ParamRef and resolves when the shape is built.
// Non-uniform lowers via gp_GTrsf + BRepBuilderAPI_GTransform so face refs survive
// (topology preserved under any affine transform). All factors must be positive
// and finite; otherwise feature.invalid-args.
.scale(factor: Editable<number> | [Editable<number>, Editable<number>, Editable<number>]): Shape
.scale(sx: Editable<number>, sy: Editable<number>, sz: Editable<number>): Shape
// Example: box(10, 10, 4).scale(param('hexSize', 2))

// Orient this shape so its current +Z axis aligns with `axis`. Sugar over .rotate() —
// preferred for cross-axis cylinders/axles. Identity [0, 0, 1] is a no-op; antipodal
// [0, 0, -1] is a deterministic 180° around X. Zero vector throws feature.invalid-args.
.alongAxis(axis: [number, number, number]): Shape

// Bounding-box query + placement normalizers — ESSENTIAL for placing fetched
// catalog parts. A `lib.fetchPart(ref)` STEP arrives at its own arbitrary
// native origin; box(l,w,h) is corner-origin (min corner at 0,0,0). Without
// normalizing, .translate(x,y,z) just nudges a part from wherever the STEP
// authored it, so real parts scatter/overlap. These three fix that. All async
// (they lower the shape to read its real AABB) — `await` them.
//
// AABB in the CURRENT world frame (after every transform appended so far), mm:
.boundingBox(opts?: { exact?: boolean }): Promise<{ min: [number,number,number]; max: [number,number,number]; size: [number,number,number]; center: [number,number,number] }>
// Translate so bbox center → world origin; returns the moved Shape.
// After recenter(), a following .translate(x,y,z) places the part's CENTER at
// (x,y,z). Pass { z:false } etc to recenter only the named axes.
.recenter(opts?: { x?: boolean; y?: boolean; z?: boolean }): Promise<Shape>
// Seat on the z=0 floor (bbox min.z → 0), centered in x/y; returns the moved Shape.
// { center:false } drops onto z=0 without moving x/y.
.seatOnFloor(opts?: { center?: boolean }): Promise<Shape>
//
//   // Place a fetched servo so its CENTER lands at (20, 0, 0):
//   const servo = await lib.fetchPart('sg90-servo');
//   (await servo.recenter()).translate(20, 0, 0);
//   // Stand a part upright on the build plate:
//   (await bracket.seatOnFloor());

// Tag this shape with a render-time role color (geometry unchanged). Through
// union() each member keeps its own color / finish on the faces it contributed;
// a color on the union result covers every face; a bore wall or fillet blend
// takes the color of the faces around it when they agree, else the body color. Tokens: 'servo' | 'gear' | 'beam' |
// 'shaft' | 'plate' | 'pin' | 'frame' | 'tool'. Hex escape hatch: any '#rrggbb'.
.color(name: 'servo' | 'gear' | 'beam' | 'shaft' | 'plate' | 'pin' | 'frame' | 'tool' | `#${string}`): Shape

// Booleans (each returns a NEW Shape that captures a 'boolean' feature record):
.union(...others: Shape[]): Shape
.subtract(...others: Shape[]): Shape
.intersect(...others: Shape[]): Shape
// Keep the overlap and both leftovers. Default keep 'parts' returns a Scene
// named intersection (A ∩ B), a_only (A − B) and b_only (B − A). A fragment
// at or below 1e-6 mm³ is omitted, so disjoint operands return two parts.
// keep 'intersection' | 'a_only' | 'b_only' returns that one Shape; an empty
// request fails. Any option key other than keep, or a non-object opts, throws
// feature.invalid-args. subtract / intersect / union are unchanged. Face refs that
// the cut splits stay ambiguous (feature.face-ref.ambiguous-after-split).
// MCP: split_keep_parts.
.split(other: Shape, opts?: { keep?: 'parts' | 'intersection' | 'a_only' | 'b_only' }): Scene | Shape
// Split one solid at an infinite plane dot(point, normal) = offset. Returns
// [positive, negative]; positive is the material on the normal side. The normal
// need not be unit length ([1, 1, 0], 20 is x + y = 20), and offset accepts a
// numeric param(). Both halves are ordinary Shapes. A plane that misses the
// body fails the empty half with feature.empty-result, never a phantom solid.
.splitByPlane(normal: [number, number, number], offset: Editable<number>): [Shape, Shape]

// Edge features:
// Simple form — single radius applied to matching edges:
.fillet(radius: number, edges?: EdgeSelector): Shape
// No `edges` = every sharp edge. Coplanar seams a union left behind are merged
// before a retry. Edges no radius builds on together with the rest are skipped,
// the rest is rounded, and feature.edge-feature.unblendable-edges-skipped (warn)
// lists them in details.skippedEdgeIds. An explicit selector still fails loudly.
// Variable-radius form — one group per blend region:
.fillet([{ edges: EdgeSelector, radius: number }, ...]): Shape
// Tapered round: radius at each edge's low end (lower coordinate on the axis the
// edge spans most), endRadius at its high end. Open edges only.
.fillet(radius, edges, { endRadius: number }): Shape
// Bevel edges (same selector shape as fillet):
.chamfer(distance: number, edges?: EdgeSelector): Shape
.chamfer([{ edges: EdgeSelector, distance: number }, ...]): Shape
// Asymmetric bevel: `distance` on the reference face, plus distance2 OR angleDeg.
// `face` defaults to the face that selected the edges; it must border every edge.
.chamfer(distance, edges, { distance2?: number, angleDeg?: number, face?: FaceSelector }): Shape

// Additive sketch-driven extrude — the counterpart of .cutout(). The closed
// profile starts on a PLANAR `face` and grows OUTWARD along its normal, then
// fuses into the body. A curved entry face is refused. End with a positive `depth` in mm or `upToFace` (a planar body face
// ahead of the entry face). Profile coordinates use the same face frame as
// cutout/hole (mm from the face centre). One valid solid with more volume than
// the base is required; a detached or unchanged result fails.
.pad(profile: PathBuilder | Sketch, opts: { face: FaceSelector | string; depth?: number; upToFace?: FaceRef }): Shape
//   boss: plate.pad(path().circle(0, 0, 6), { face: 'top', depth: 8 })

// Face features:
.shell(thickness: number, opts: { face?: FaceSelector | FaceSelector[]; closed?: true }): Shape  // name faces to open them
// Open several faces in one shell: a sleeve open at both ends.
.shell(thickness: number, { face: ['top', 'bottom'] }): Shape  // e.g. { face: ['top', 'bottom'] }
// Sealed hollow body: keep every face and leave an internal cavity.
.shell(thickness: number, { closed: true }): Shape  // e.g. box(40, 30, 20).shell(2, { closed: true })
// Outward wall: the body stays as the cavity and each face moves out by the
// wall (sharp edges stay sharp). Needs `face`; refused with `closed`.
.shell(thickness: number, { face, direction: 'outward' }): Shape  // e.g. box(40, 30, 20).shell(2, { face: 'top', direction: 'outward' })
// Direct face edit. Positive distance / an outward vector grows the solid.
// A planar face slides along its normal. A FULL 360° cylindrical face changes
// radius: on a bore the wall normal points at the axis, so +1 mm narrows a
// 10 mm bore to 8 mm; on a boss it grows a 20 mm boss to 22 mm. Partial
// cylinders, cones, spheres and free-form faces are refused by name
// (`feature.face-edit.rejected`). A FaceQuery is a SET selector:
// every face it matches moves (`{ byNormal: 'X' }` moves all +X-facing walls;
// `near` still means the one closest face). Select one cylindrical face per
// call. When a multi-face selection contains a face that cannot slide, the
// others move and the refused face is reported as `feature.face-edit.skipped`
// (warn); a one-face selection fails closed. A slide into a pocket may expose
// tangent fillet strips, which is a valid result; a step on an outer face is
// refused. `kernel: 'smlib'` uses the guarded native Part.offsetFaces /
// Part.moveFaces and stays planar.
.offsetFaces(faces: FaceSelector | string | Array<FaceSelector | string>, distance: Editable<number>): Shape
.moveFaces(faces: FaceSelector | string | Array<FaceSelector | string>, by: [Editable<number>, Editable<number>, Editable<number>]): Shape
//   box(40, 30, 10).offsetFaces('top', 2)
//   plate.offsetFaces({ byNormal: 'X', ofSurfaceType: 'PLANE' }, 6)  // every +X planar wall
//   bore.offsetFaces({ ofSurfaceType: 'CYLINDER' }, 1)              // Ø10 bore -> Ø8
//   box(40, 30, 10).moveFaces(kc.q.face(kc.q.createdBy(plateId)), [0, 0, -1])
// Draft — taper faces for mold release (Slice E). angleDeg: 0–90.
// face accepts one selector or an array; every selected face shares one pull
// direction and one neutral plane, so the result matches tapering them in turn.
// neutralPlane names the PLANAR face where the drafted faces keep their original
// position: a canonical face name or a face label. It is honored exactly there
// (box(40, 30, 20).draft(10, { face: 'front', neutralPlane: 'top' }) keeps the
// top edge fixed); omit it to derive the plane at the body extent opposite the
// pull direction. An unknown or non-planar neutralPlane fails with
// feature.invalid-args; a plane parallel to the drafted face fails with
// feature.draft.failed. pullDir defaults to the direction derived from the
// first selected face.
// Any key other than face, neutralPlane and pullDir throws feature.invalid-args
// (e.g. pullDirection is not pullDir).
.draft(angleDeg: Editable<number>, opts: { face: FaceSelector | string | (FaceSelector | string)[]; neutralPlane?: string; pullDir?: [number, number, number] }): Shape
//   box(40, 30, 20).draft(2, { face: ['front', 'back', 'left', 'right'], neutralPlane: 'bottom', pullDir: [0, 0, 1] })

// Lattice infill (TPMS) — LAST step of a body chain; the result is a mesh solid.
// type: 'gyroid' | 'schwarzP' | 'diamond' | 'neovius' (default gyroid);
// variant: 'sheet' (wall mm on the minimal surface) | 'network' (density = solid fraction);
// skin: solid outer wall that follows every face, holes included (default 1.2; 0 = open cells);
// grade: { from: 'surface' | 'holes', near, far?, over } (wall or density at the source,
//   blending to far / the base value over `over` mm) or { from: 'fea', study?, bands? }
//   (in-process solve of the body's feaStudy; stress bands -> solid fraction);
// frame: 'part' (follows the primitive's rotations, default) | 'world' | 'cylindrical'.
// Output: watertight, outward-wound triangle mesh (volume, mass properties, STL / 3MF / OBJ);
// no booleans / fillets / holes / STEP after it (feature.lattice.mesh-input).
.lattice({ type?, variant?, cell, wall?, density?, skin?, grade?, frame?, axis?, resolution?, tolerance? }): Shape
//   bracket.lattice({ type: 'gyroid', cell: 6, wall: 0.8, skin: 1.2, grade: { from: 'holes', near: 2, over: 8 } })

// Symmetry operations:
// Pure reflection across a cardinal plane (no union — volume unchanged, handedness flipped):
.reflect(plane: 'xy' | 'xz' | 'yz' | { plane: 'xy' | 'xz' | 'yz'; offset: number }): Shape
// Boolean union of the source and its reflection — produces a symmetric part.
// The vector form uses a point on the plane and a finite, non-zero normal:
.mirror(plane: 'xy' | 'xz' | 'yz' | { plane: 'xy' | 'xz' | 'yz'; offset: number } | { origin: [number, number, number]; normal: [number, number, number] }): Shape
// mirror rejects unknown keys in either plane-object form; reflect stays cardinal-only.

// Mechanical patterns:
.patternLinear({ count, direction, spacing }: { count: number; direction: [number, number, number]; spacing: number }): Shape
.patternGrid({ x, y }: { x: { count: number; direction: [number, number, number]; spacing: number }; y: { count: number; direction: [number, number, number]; spacing: number } }): Shape
.patternCircular({ count, axis, angleDeg?, pivot? }: { count: number; axis: [number, number, number] | 'X' | 'Y' | 'Z' | '-X' | '-Y' | '-Z'; angleDeg?: number; pivot?: [number, number, number] }): Shape  // copies rotate about the axis LINE: pivot is a point on it in world mm, e.g. flange.bolt.patternCircular({ count: 6, axis: 'Z', pivot: [40, 25, 0] }). Omit pivot to rotate about the world ORIGIN: build the source at its radius first, e.g. peg.translate(20, 0, 0).patternCircular({ count: 6, axis: 'Z' })

// Apply an SE(3) Transform (returned by SolvedKinematics.transform()) to a shape.
// Decomposes to translate + rotate via the existing transform pipes; no rebake.
.transform(t: Transform): Shape

// Eager lowering (for inspection; rarely called by agents directly):
.lower() — internal; do not call from a script
```

`EdgeSelector = EdgeQuery | EdgeSegment[] | { face: string | FaceQuery } | undefined`
`FaceSelector = CanonicalFace | string (label) | FaceQuery`
`CanonicalFace = 'top' | 'bottom' | 'left' | 'right' | 'front' | 'back'`

**Declare drawing review** with `shape.drawingReview(plan)` to bind required geometric callouts and engineering decisions to this shape and downstream mechanical drawings. The plan has `id`, `requirements: [{ id, featureId, annotationId: 'authored:<dimension id>', expectedKind: 'linear' | 'diameter' | 'radius' | 'angular', role: 'critical' | 'reference', reason }]` and `decisions: [{ id, kind: 'datum' | 'fit' | 'tolerance' | 'dimension' | 'other', featureId, prompt, resolution?: { note, provenance } }]`. Both arrays are required; at least one must contain an entry. Unknown fields, empty strings and duplicate IDs reject. This virtual declaration returns the same shape and creates no geometry. See `kernelcad-drawings` for export review options and statuses. Coverage proves declared callout presence; it does not certify fits, tolerances or manufacturing.

**Declare dimensions** the viewer should show with `shape.dimension(spec)`: optional nonempty `id` gives its stable `authored:<id>` drawing identity; a declaration only, it returns the same shape and adds no geometry. `{ kind: 'linear', from, to, label? }` measures between two anchors, each a point `[x, y, z]`, `{ edge: EdgeQuery }` or `{ face: FaceQuery }`; a circular edge anchor means the circle centre, so two holes give their centre distance. `{ kind: 'diameter' | 'radius', edge, label? }` calls out one circular edge (`Ø5`, `R3`). `{ kind: 'angular', from, to, label? }` measures between two edges. A label is a name, not a number: a linear dimension reads `<label> <value>` (`hole spacing 30`), so never type the number into the label. Optional `tol` is a bilateral millimetre number (`0.1` means ±0.1), `{ upper, lower }` signed deviations, or `{ plus, minus }` drawing magnitudes; `analyze_tolerance_stack` reads that declaration, and a fit class such as `'H7'` is refused. Declared dimensions turn the viewer's Dimensions toggle on by default, and a shared project link with `?dims=1` forces it on. `evaluate_script` returns them as `dimensions: [{ text, kind, source }]`, so check the text before you publish. Recipe: `dimension-callouts`.

```typescript
const holeAt = (x: number, y: number) => ({ edge: { ofCurveType: 'CIRCLE' as const, near: [x, y, 6] as [number, number, number] } });
const plate = box(60, 40, 6)
  .holes('top', { positions: [{ u: -15, v: 0 }, { u: 15, v: 0 }], diameter: 5, depth: 'through' })
  .threadedHole('top', { u: 0, v: 12, spec: 'M5', depth: 8 }) // ISO tapped hole by designation; modeled: true cuts the thread
  .dimension({ kind: 'linear', from: holeAt(15, 20), to: holeAt(45, 20), label: 'hole spacing' }); // "hole spacing 30"
```

**Loads from motion.** `feaStudy({ loadsFrom: { motion, part } })` takes the worst sampled joint wrench from `kinematic.motionLoad` instead of a hand-typed load. `partLoads` ranks samples by a named proxy (section bending stress, else joint-moment magnitude); the study applies the selected force + moment as a statically equivalent remote load and records the pose in the summary and S2 ledger. `loads` and `loadsFrom` are mutually exclusive; a part with no sampled load throws at capture.

**Rocket flight study.** `arm.flightStudy({ motor, aero, launch, recovery, minStabilityCal })` (or `shape.flightStudy` for a one-solid rocket) declares a model-rocket flight. Mass and CG come from the parts; name the motor stand-in with `motor.part` (its mass is replaced by `totalMassKg`, propellant burns with impulse). Name `aero.nose.part` and `aero.fins: { count, part }` and the Barrowman CP comes from that geometry (root / tip chord, span, sweep, position); otherwise declare the dimensions in mm. `minStabilityCal` fails evaluate with `flight.stability.below-min`. `run_flight` returns apogee, max speed / acceleration, rail-exit speed, descent rate, a t/z/v/a/p_static series and an animationView track. The script must `return arm.model()`.

```typescript
arm.flightStudy({
  motor: { thrustCurve: [[0, 0], [0.15, 30], [1.9, 12], [2.12, 0]], totalMassKg: 0.062, propellantKg: 0.03, part: 'motor' },
  aero: { cd: 0.55, nose: { shape: 'ogive', part: 'nose' }, fins: { count: 3, part: 'fins' } },
  launch: { railM: 1.5, siteAltitudeM: 120 },
  recovery: [{ part: 'chute', cd: 1.5, diameterMm: 450, deploy: 'apogee+1', separates: ['nose'] }],
  minStabilityCal: 1,
});
return arm.model();
```

### Sketch methods

A `Sketch` is produced by `path()...close()`. All Sketch methods return a `Shape` (or another `Sketch` for `reflect`, `translate`, `rotate`, `scale`, `offset` and the 2D booleans).

```typescript
// Extrude closed sketch normal to its plane by `depth` (mm; number or ParamRef).
// twistAngle (deg; number or ParamRef) is real twisted-extrude geometry: the
// profile rotates about the sketch origin through the sweep, so a profile that
// does not touch the origin changes its bounding box. Face-bound extrudes
// (projectCurve output) reject a non-zero twist with feature.invalid-args,
// as does any unknown option key.
// taperDeg (deg; number or ParamRef, strictly inside -90..90) drafts the side
// walls about the sketch plane: positive narrows the profile toward the far end
// by depth*tan(taperDeg) per side, negative widens it. Not with twistAngle or a
// face-bound sketch; a taper that closes the profile emits
// feature.extrude.taper-failed. Example: drafted boss
//   path().moveTo(-10,-10).lineTo(10,-10).lineTo(10,10).lineTo(-10,10).close().extrude(10, { taperDeg: 3 })
// symmetric: true extrudes depth/2 to each side of the sketch plane (a
// mid-plane extrude, z = -depth/2..depth/2); depth stays the total thickness.
// Not with taperDeg, twistAngle or a face-bound sketch (feature.invalid-args).
// Example: 8 mm link bar centred on z = 0
//   path()...close().extrude(8, { symmetric: true })
.extrude(depth: Editable<number>, opts?: { faceLabels?: Record<string, CanonicalFace | FaceQuery>; twistAngle?: Editable<number>; taperDeg?: Editable<number>; symmetric?: boolean }): Shape

// Revolve around the Z axis (360 degrees unless angleDeg; number or ParamRef).
// Profile coords are (radial-X, axial-Z); all x >= 0. A partial revolve
// starts on the sketch plane (y = 0) and turns toward +Y. symmetric: true
// spans angleDeg/2 to each side of the sketch plane (a mid-plane revolve);
// angleDeg stays the total angle, and a full 360 revolve is unchanged.
// Example: 90 degree pipe elbow with its end faces at +/-45 degrees
//   path().circle(30, 0, 8).revolve({ angleDeg: 90, symmetric: true })
.revolve(opts?: { angleDeg?: Editable<number>; faceLabels?: Record<string, CanonicalFace | FaceQuery>; symmetric?: boolean }): Shape

// Sweep this profile along a 3D rail.
// For polyline and smooth spines, a single connected section can have enclosed
// openings. For a hollow elbow, await outer.subtract(bore) before sweeping.
// spine: 'polyline' (default) keeps real corners — pipe runs, L-bends;
//   transitionMode ('right' | 'transformed' | 'round') picks how those corners are bridged.
// spine: 'smooth' builds ONE B-spline spine through the rail points and places the
//   profile at the rail start — REQUIRED for rails that sample a smooth curve
//   (helix(...), threads, organic paths). A polyline spine on a dense smooth rail
//   produces per-segment tubes that do not sew and fail the watertight export verify.
// spine: 'helix' (rails from helix(...) only) sweeps along the EXACT helix by
//   screw motion — the mode for threads, worms and helical grooves. The profile is
//   read in the AXIAL plane through the rail start: profile x = radial offset from
//   the helix point (+ = away from the axis), profile y = offset along the axis. A
//   60° ISO V thread section sweeps to a valid solid. Keep the profile's axial
//   extent below the pitch and off the axis, or lowering fails with
//   feature.invalid-args. frenet / transitionMode do nothing here.
// frenet: true rotates the profile with the rail curvature.
// section: 'transverse' (spine 'helix' only): the profile is the cross-section
//   PERPENDICULAR to the axis, sketch origin on the axis — a twisted extrusion that
//   turns once per pitch (how threadedRod builds a whole rod without a boolean).
// bendRadius (mm; number or ParamRef) replaces every interior polyline corner
//   with a tangent arc of this centreline radius before the sweep. The exact
//   line-and-arc spine sews a curved profile into one valid solid and matches the
//   analytic bent-centreline volume — the supported circular pipe elbow, where
//   transitionMode 'round' leaves a circular profile unsewn. Requires the default
//   spine 'polyline' and transitionMode 'right'; a leg too short for its tangent
//   arcs throws feature.invalid-args naming the leg.
// Any key other than frenet, transitionMode, spine, section, faceLabels and
// bendRadius throws feature.invalid-args (e.g. transition: 'round' is not transitionMode).
.sweep(rail: [number, number, number][], opts?: { frenet?: boolean; transitionMode?: 'right' | 'transformed' | 'round'; spine?: 'polyline' | 'smooth' | 'helix'; section?: 'axial' | 'transverse'; bendRadius?: Editable<number> }): Shape

// Loft through one or more additional sections to produce a 3D solid.
// Use for nozzles (round-to-square), wings, fairings, transition pieces,
// twisted blades and staggered stacks.
// opts.spacing stacks sections on XY planes at z = 0, spacing, 2*spacing, ...;
// of the rotation controls only twistDeg/twistCenter apply there (per-plane
// rotationDeg requires opts.planes). opts.planes overrides with explicit
// per-section placement and each entry may add rotationDeg. Every entry
// needs plane ('XY' | 'YZ' | 'XZ', upper case unlike mirror's 'xy') and an
// [x, y, z] origin. Unknown option keys (top-level or per-plane), a missing or
// lower-case plane, and a missing origin throw feature.invalid-args.
.loft(other: Sketch | Sketch[], opts?: {
  spacing?: Editable<number>;
  planes?: { plane: 'XY' | 'YZ' | 'XZ'; origin: [Editable<number>, Editable<number>, Editable<number>]; rotationDeg?: Editable<number> }[];
  twistDeg?: Editable<number>;
  twistCenter?: [Editable<number>, Editable<number>];
  ruled?: boolean;
  startPoint?: [Editable<number>, Editable<number>, Editable<number>];
  endPoint?: [Editable<number>, Editable<number>, Editable<number>];
  faceLabels?: Record<string, CanonicalFace | FaceQuery>;
  rails?: Curve3D[];
}): Shape

// Sections may carry holes (one outer loop plus inner loops, as produced by
// the sketch booleans). The outer loops loft into the wall and each matching
// hole loop lofts into a through-cutter, so a tapered tube is one feature.
// Give every section the same loop count; holes are paired by position, not
// by the reader's raw loop order. Holed sections cannot use startPoint /
// endPoint, and rail-guided lofts reject holes (loft the wall, then cut).

// Reflect this sketch's path across an axis, returning a new Sketch.
// 'x' negates y-coords; 'y' negates x-coords; { axis, offset } reflects across a parallel axis.
// Arc winding is inverted automatically. Labels are preserved. Reflection stays
// symbolic: ParamRef coords (and a ParamRef offset) reflect to ParamRef
// expressions, so the reflected sketch tracks param edits.
.reflect(axis: 'x' | 'y' | { axis: 'x' | 'y'; offset: Editable<number> }): Sketch

// Move, turn or uniformly resize this sketch in its own plane, returning a new
// Sketch. Synchronous (no await). The source is unchanged, so one profile can
// be placed several times. Every loop is transformed, holes included, and arcs
// stay exact arcs. Calls chain in order: .rotate(90).translate(20, 0) turns
// about the origin, then moves. rotate is counter-clockwise; center defaults
// to the sketch origin [0, 0]. dx, dy, factor, center and ParamRef coordinates
// stay symbolic. angleDeg must be a plain number (parameter expressions have
// no sin/cos). factor must be > 0. A sketch.text sketch is refused: use its
// position / rotation / size options.
.translate(dx: Editable<number>, dy: Editable<number>): Sketch
.rotate(angleDeg: number, center?: [Editable<number>, Editable<number>]): Sketch
.scale(factor: Editable<number>, center?: [Editable<number>, Editable<number>]): Sketch

// Parallel curve of this closed profile, `distance` mm away. ASYNC: await it.
// The profile is the region inside the first loop and outside the hole loops.
// distance > 0 grows the region (outline outward, holes smaller); distance < 0
// shrinks it (outline inward, holes larger). Lines stay lines, arcs stay arcs.
// corners: 'round' (default) joins an outward-moving corner with an arc of
// radius |distance|; 'sharp' extends the neighbouring segments until they meet.
.offset(distance: number, opts?: { corners?: 'round' | 'sharp' }): Promise<Sketch>

// 2D booleans of closed profiles. ASYNC: await them. A profile is the region
// inside its first loop and outside its hole loops. Lines stay lines, arcs
// stay arcs, and a boundary shared by two profiles disappears.
.union(other: Sketch | Sketch[]): Promise<Sketch>      // this plus every other profile
.subtract(other: Sketch | Sketch[]): Promise<Sketch>   // this minus every other profile
.intersect(other: Sketch | Sketch[]): Promise<Sketch>  // what this shares with every other profile
```

**Offset a profile.** `offset` makes a wall, a clearance pocket or a groove from one outline, without a second hand-written path:

```ts
const outline = path().moveTo(0, 0).lineTo(60, 0).lineTo(60, 40).lineTo(0, 40).close();
const cavity = await outline.offset(-2);                       // 2 mm wall all round
const tray = outline.extrude(20).subtract(cavity.extrude(18).translate(0, 0, 2));
```

The offset is computed when the script runs. Thus `distance` and every coordinate of the source profile must be a plain number: a `param()` reference throws `feature.invalid-args`, because the result could not follow a later parameter edit. A spline segment also throws `feature.invalid-args`. A result that is not one profile is refused: `feature.sketch-offset.collapsed` when nothing is left (inset of half the narrowest width or more), `feature.sketch-offset.split` when a neck or gap closes, a hole reaches the boundary, or the result touches itself at exactly this distance. Use a smaller distance, or offset each region as its own sketch.

**Combine profiles.** `union`, `subtract` and `intersect` build one outline from simple shapes, so you do not compute where a circle meets a line by hand:

```ts
const body = path().moveTo(-4, 0).lineTo(4, 0).lineTo(4, 14).lineTo(-4, 14).close();
const keyhole = await body.union(path().circle(0, 18, 7));     // slot plus round head
const plate = await path().moveTo(-15, -6).lineTo(15, -6).lineTo(15, 32).lineTo(-15, 32).close()
  .subtract(keyhole);                                         // keyhole becomes a hole
return plate.extrude(3);
```

The result is an ordinary sketch: extrude, revolve, loft, `offset` or combine it again. The boolean is computed when the script runs. Thus every coordinate of every profile must be a plain number: a `param()` reference throws `feature.invalid-args`, because the result could not follow a later parameter edit, and a spline segment also throws `feature.invalid-args`. For those profiles, extrude each sketch and combine the solids. A result that is not one outline with holes is refused: `feature.sketch-boolean.empty` when no area is left, `feature.sketch-boolean.split` when the result is several separate regions (a union of profiles that do not overlap, a subtract that cuts the profile in two) or touches itself at a point.

**Twisted blades / staggered sections.** Two ways to twist a loft. `twistDeg` distributes an even total twist across the sections — first section at 0°, last section at `twistDeg`. A per-plane `planes[].rotationDeg` overrides the distributed angle for that section only (`rotationDeg ?? twistDeg * i / (N - 1)`). Both rotate in section space about `twistCenter` (default `[0, 0]` — the sketch-local origin of each section, NOT the 3D plane `origin` you passed in `planes`), which is how a turbine blade profile is rotated about its stacking axis. In non-rail lofts, sections built from NURBS path segments (`.spline` / `.nurbsSegment` / `.hermiteG2`) honor `plane`, `origin`, and rotation exactly like ordinary sections. The twist option name differs by operation: extrude twists with `twistAngle`, loft with `twistDeg`.

```ts
// Twisted blade: two sections, the tip rotated 30° about its stacking center.
const root = path().moveTo(-6, -1).lineTo(6, -1).lineTo(6, 1).lineTo(-6, 1).close();
const tip  = path().moveTo(-3, -0.5).lineTo(3, -0.5).lineTo(3, 0.5).lineTo(-3, 0.5).close();
const blade = root.loft(tip, {
  planes: [
    { plane: 'XY', origin: [0, 0, 0], rotationDeg: 0 },
    { plane: 'XY', origin: [0, 0, 40], rotationDeg: 30 },
  ],
  twistCenter: [0, 0],
});
```

**Rail-guided loft limitation.** `opts.rails` currently neither supports section rotation (any non-zero `twistDeg` or `rotationDeg` is rejected with a `feature.invalid-args` lowering error) nor applies `planes[].origin` to NURBS sections — use line/arc section sketches or drop the rails if you need either. Rails also reject sections with holes; loft the outer wall first, then cut each bore as its own lofted cutter.

### PathBuilder methods

`path()` returns a `PathBuilder`. Chain these calls; finish with `.close()` to get a `Sketch`.

```typescript
.moveTo(x: Editable<number>, y: Editable<number>): PathBuilder      // Required first call — sets the start point.
.lineTo(x: Editable<number>, y: Editable<number>): PathBuilder      // Straight segment to (x, y).
.tangentArc(x: Editable<number>, y: Editable<number>): PathBuilder  // Arc continuing tangent from prior segment.
.threePointsArc(x: Editable<number>, y: Editable<number>, midX: Editable<number>, midY: Editable<number>): PathBuilder  // Arc through start, mid, end.
.sagittaArc(x: Editable<number>, y: Editable<number>, sagitta: Editable<number>): PathBuilder  // Arc by chord + perpendicular bulge. Sign chooses side.
.bulgeArc(x: Editable<number>, y: Editable<number>, bulge: Editable<number>): PathBuilder      // Arc by chord + DXF bulge factor (tan(angle/4)).
.radiusArc(x: Editable<number>, y: Editable<number>, radius: Editable<number>): PathBuilder    // Arc by chord + explicit radius; sign chooses side.
.smoothSpline(x: Editable<number>, y: Editable<number>, opts?: { startTangent?: [Editable<number>, Editable<number>]; endTangent?: [Editable<number>, Editable<number>] }): PathBuilder  // C1-smooth single-segment spline to (x, y); inherits start tangent. Arrives along opts.endTangent (an [x, y] direction of travel); default is the sketch +X direction. opts.startTangent replaces the inherited direction. reflect / translate / rotate / scale keep the curve shape. Unknown option keys and zero-length tangents throw feature.invalid-args at capture.
.spline(points: Array<[Editable<number>, Editable<number>]>, opts?: { tension?: Editable<number>; startTangent?: [Editable<number>, Editable<number>]; endTangent?: [Editable<number>, Editable<number>] }): PathBuilder    // Include current pen position as points[0]. Unknown option keys throw feature.invalid-args at capture. Verify the resulting bounds: dense sharp turns can overshoot; use bounded piecewise Bezier curves for dimension-controlled silhouettes. See kernelcad-nurbs.
.nurbsSegment(controlPoints: Array<[Editable<number>, Editable<number>]>, opts?: { degree?: number; weights?: number[]; knots?: number[] }): PathBuilder  // (Slice D) Explicit B-spline control polygon — controlPoints[0] must match current pen; unknown option keys throw feature.invalid-args at capture. See kernelcad-nurbs.
.bezierTo(c1: [Editable<number>, Editable<number>], c2: [Editable<number>, Editable<number>], end: [Editable<number>, Editable<number>]): PathBuilder  // Exact cubic Bezier (SVG C) from the pen.
.quadraticTo(c: [Editable<number>, Editable<number>], end: [Editable<number>, Editable<number>]): PathBuilder  // Exact quadratic Bezier (SVG Q) from the pen.
.ellipseArc(x: number, y: number, rx: number, ry: number, opts?: { rotationDeg?: number; largeArc?: boolean; clockwise?: boolean }): PathBuilder  // Exact elliptical arc (SVG A, Y up) from the pen. Default: the arc of 180° or less, counterclockwise. Plain numbers only. 2:1 tank head: path().moveTo(0, 0).lineTo(40, 0).ellipseArc(0, 20, 40, 20).close().revolve()
.slot(cx: Editable<number>, cy: Editable<number>, opts: { width: Editable<number>; centerDistance?: Editable<number>; length?: Editable<number>; angleDeg?: number }): Sketch  // Closed slot (stadium), terminal like circle(). width = diameter of the round ends; give centerDistance (between arc centres) OR length (overall, end to end), never both; angleDeg turns the long axis from +X. plate.cutout(path().slot(0, 0, { width: 10, centerDistance: 20 }), { face: 'top', depth: 'through' })
.ellipse(cx: Editable<number>, cy: Editable<number>, rx: Editable<number>, ry: Editable<number>, opts?: { rotationDeg?: number }): Sketch  // Exact closed ellipse (area π·rx·ry). Terminal, like circle(). Sketch.offset, sketch booleans and cutout() do not take it; for an elliptical hole subtract path().ellipse(...).extrude(d).
.hermiteG2(a: HermiteEndpoint2D, b: HermiteEndpoint2D): PathBuilder  // (Slice D) 2D quintic-Hermite G2 transition. See kernelcad-nurbs.
.tangentCircle(entities: TangentEntity2D[], opts?: { radius?: Editable<number>; near?: [Editable<number>, Editable<number>] }): Sketch  // Circle TANGENT to other geometry. 2 entities + opts.radius = sketch-fillet; 3 entities, no radius = through-three. Terminal, like circle().
.tangentLine(a: TangentEntity2D, b: TangentEntity2D, opts?: { near?: [Editable<number>, Editable<number>] }): PathBuilder  // Segment along the line tangent to two circles — the belt/pulley move. Both entities must be circles.
.label(name: string): PathBuilder               // Tag the prior segment for fillet/chamfer/shell by name.
.close(): Sketch                                // Close path; returns a Sketch.
```

`tangentCircle` / `tangentLine` take entities of the form `{ kind: 'line', from: [x,y], to: [x,y] }` (an INFINITE line; `from`->`to` sets direction) or `{ kind: 'circle', center: [x,y], radius }`, each with an optional `side: 'outside'` (default) `| 'enclosed' | 'enclosing' | 'unqualified'`. Points are not supported. These constructions have SEVERAL solutions (a radius-r circle tangent to two perpendicular lines has four, one per quadrant). `side` filters first, `opts.near: [x,y]` then picks the closest solution, and if more than one still survives the build FAILS with `sketch.tangency.ambiguous` listing every candidate rather than guessing. No such construction existing fails with `sketch.tangency.no-solution` naming the geometric reason.

Every PathBuilder coord and scalar accepts `Editable<number>` (`number | ParamRef<number>`), so symbolic params survive into capture and the dispatcher's pre-resolve substitutes them at lower time. That includes `.circle(cx, cy, r, segments?)` (exact arcs by default; with `segments` each polygon vertex is captured as `cx + r·cos θ`, and `segments` stays a plain integer), `.ellipse(cx, cy, rx, ry)` (its `rotationDeg` stays a plain number), `tangentCircle` / `tangentLine` entity coordinates and radii, and the `extrude` / `revolve` / `loft` / `reflect` scalars above. Capture-time checks read the param's current value, not a placeholder. The exception is `.ellipseArc(...)`: its centre is solved at capture, so it takes plain numbers only. Raw `sweep` rail arrays stay numeric; a rail from `helix(...)` is the parametric one. Build derived dimensions with the ParamRef arithmetic methods (`.add`, `.subtract`, `.multiply`, `.divide`, `.negate`, `.min`, `.max`, `.abs`, `.clamp`).

### 2D text (sketch.text)

Drop a string of glyph outlines into a sketch as a single closed-region primitive. The bundled font is an industry-standard sans-serif default; pass `font: fontPath('/abs/path/to/your.ttf')` to load any TTF.

```typescript
// Engraved label: cut text into a plate.
const plate = box(80, 30, 3);
const label = sketch.text("KERNEL", { size: 12, align: 'center', position: [40, 15] }).extrude(1.5);
return plate.subtract(label.translate(0, 0, 1.5));

// Raised logo: extrude text upward as a protrusion.
const base = extrudeRect(60, 60, 2);
const logo = sketch.text("KC", { size: 20, align: 'center', position: [0, 0], rotation: 15 }).extrude(1.5);
return base.union(logo.translate(0, 0, 2));
```

Options:
- `size` (required, mm): glyph cap height.
- `align` (`'left' | 'center' | 'right'`, default `'left'`): horizontal alignment relative to `position`. Vertical alignment is always baseline.
- `position` (`[x, y]`, default `[0, 0]`): anchor point in the sketch's local plane.
- `rotation` (degrees CCW, default `0`): rotation around `position`.
- `font` (default = bundled): logical name (must be previously loaded) OR `fontPath('/abs/file.ttf')`.

Returns a single `Sketch` covering the whole string — chain `.extrude(depth)` to land 3D text.

### Constrained sketches (v0.4 MCP)

The script `path()` API remains the way to author production geometry. The v0.4 constrained-sketch MCP tools are for side-effect-free sketch solving and agent discovery: pass explicit `POINT`, `LINE`, and `CIRCLE` entity records plus a constraint list, then use the returned coordinates to author or adjust a script.

Supported constraint types:

`COINCIDENT`, `DISTANCE`, `HORIZONTAL`, `VERTICAL`, `PARALLEL`, `PERPENDICULAR`, `EQUAL_LENGTH`, `TANGENT`, `RADIUS`, `ANGLE`, `CONCENTRIC`, `SYMMETRIC`

Minimal tool flow:

- `inspect({ of: 'constraints', constraints? })` — discover the supported types and echo the current constraint list.
- `add_constraint({ constraints?, constraint })` — validate one constraint and return a new list; no session state is mutated.
- `solve_sketch({ entities, constraints })` — solve a 2D constraint set and return `{ ok, entities, constraints }` or validation errors; no script is modified.

Entity and selection recovery:

- If a constraint references a missing id, list the entity ids you are passing and fix the `entities` array before solving.
- If a `LINE` references non-POINT endpoints or a `CIRCLE` references a non-POINT center, replace the referenced id with a `POINT`.
- If a constraint reports the wrong entity count, check the type arity: most types use 2 entities; `RADIUS` uses 1, `ANGLE` uses 1 or 2, and `SYMMETRIC` uses 3.
- If `DISTANCE`, `RADIUS`, or `ANGLE` reports a missing value, add a numeric `value`.
- If the type is unsupported, call `inspect({ of: 'constraints' })` or `lookup_api({})` and choose one of the supported types above.

## Threads

ISO metric threads.

- Designations: `'M6'` = coarse pitch from the ISO 261 table (M1–M64); `'M6x0.75'` sets the pitch and works for any size (`'M70x4'` jar neck). `isoThread(spec)` returns the numbers (pitch, minor/pitch diameter, tap drill) for callouts and clearance holes. `metricThreadFromDiameter(12)` goes the other way (nominal diameter → `M12x1.75`). `kind: 'tap_drill'` matches D − P (`5` → M6). `kind: 'auto'` tries nominal within 0.05 mm, then tap drill within 0.1 mm. An unknown or equidistant diameter throws `feature.invalid-args`. A clearance bore is not a tap — `clearanceFitForHoleDiameter` / `threadForHoleDiameter` stay the ISO 273 path. MCP: `resolve_metric_thread`.
- External thread: `threadedRod({ spec, length })` — real 60° profile along +Z from z = 0, one helical sweep, valid solid, STEP-exportable. `chamfer: true` for 45° ends (one more boolean), `cosmetic: true` for an instant major-diameter cylinder with the spec in metadata, `clearance` (≤ pitch/10) for printed fits. Union a head for a bolt; union onto a body for a neck.
- Internal thread: `body.hole(face, { u, v, diameter: 12, depth, thread: true })` fills the coarse pitch from that nominal diameter and records `metadata.threadSpec`. `{ fromDiameter: true }` is the same with `modeled` / `clearance`. An explicit `{ pitch }` is unchanged, and a pitch that disagrees with `fromDiameter` is refused. `body.threadedHole(face, { u, v, spec, depth })` still names the designation; `diameter: 12` is the alias, and both together must agree within 0.05 mm. Default cosmetic (minor-diameter bore + recorded thread, fast); `modeled: true` cuts the real thread (seconds), with `clearance` (≤ pitch/8) of play.
- Mating in phase: the rod's ridge crosses +X at every z = k·pitch and a modelled hole's groove crosses its face u-axis at the entry face, so put the hole's entry face on a whole pitch of the rod (e.g. lift the nut by k·P). Verify with `verify({ check: 'dfm' })` / interference — a cosmetic hole on a modelled rod reports interfering, as it should.
- Example: `examples/threads/threaded-jar-and-lid.kcad.ts` (M64 × 4 neck + tapped lid).

## Labels — naming faces at creation time

Declare a label on a creating op via the `faceLabels` option. The value map accepts two kinds of entries:

**Canonical alias** — give a custom name to a canonical face:

```typescript
box(10, 10, 5, false, { faceLabels: { lid: 'top', base: 'bottom' } })
  .fillet(2, { face: 'lid' });
```

**Query-based label** — name a face that has no canonical name, via `FaceQuery`:

```typescript
extrudeRect(20, 10, 5, { faceLabels: { rim: { atZ: 5, parallelTo: 'XY' } } })
  .shell(1, { face: 'rim' });
```

Labels survive transforms (`.translate`, `.rotate`, `.scale`, `.reflect`, `.mirror`) and unambiguous booleans (`.subtract`, `.union`, `.intersect`) — the same lineage rules as canonical face refs. Splitting booleans emit `feature.face-ref.ambiguous-after-split`.

`sphere` does not accept `faceLabels` (no canonical face names; query targets undefined). Use a different primitive if labels are needed.

Discover labels on a script with the `inspect({ of: 'face-labels' })` MCP tool — it surfaces both `faceLabels`-declared labels (creating-op metadata) and sketch-segment labels (`path().label('rim')`).
