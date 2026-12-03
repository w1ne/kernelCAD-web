// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { CaptureSession } from './capture/captureSession';
import { makeAssembly, type Assembly } from './capture/assembly';
import { declareConfigurations, definePartShape } from './capture/partDefinition';
import { Shape } from './capture/proxy';
import type { Sketch, PathBuilder } from './capture/sketch';
import type { SurfaceProxy } from './capture/surfaceProxy';
import type { Curve3D } from './capture/curveProxy';
import type { Vec3, PlaneSpec, FeatureId } from '../shared/intent/types';
import type {
  EdgeQuery,
  EdgeSegment,
} from '../kernel/backends/occt/edgeQueries';
import type { ReferenceImageHandle, ReferenceImageScale } from '../shared/intent/referenceImageRecord';
import type {
  RenderEnvironmentSpec,
  RenderEnvironmentHandle,
} from '../shared/intent/renderEnvironmentRecord';
import type {
  CameraTargetHandle,
} from '../shared/intent/cameraTargetRecord';
import type {
  AnimationViewHandle,
  AnimationViewSpec,
} from '../shared/intent/animationViewRecord';
import type { DfmSpec, DfmSpecHandle } from '../shared/intent/dfmSpecRecord';
import type { RequirementPredicate } from './requirements/predicates';
import type { RequirementSelectionHandle } from './requirements/predicates';
import type { TubeSpecMetadata } from '../shared/intent/tubeRecord';
import type { TubeOptions, TubeSpec } from './capture/tubeRecords';
import type { RailPoint } from './helix';
import type { HermiteEndpoint } from '../kernel/geometry/hermiteG2';
import type { SketchModule } from './sketch/index';
import type { FontPath } from '../shared/fonts/fontPath';
import type { FromStepOptions } from './parts/fromSTEP';
import type { FromNativeCADOptions } from './parts/fromNativeCAD';
import type { From3MFOptions, FromIGESOptions, FromOBJOptions, FromPLYOptions, FromSTLOptions, MeshFromGLBOptions } from './parts/fromMeshFormats';
import type { FetchPartOpts } from './parts/fetchPart';
import type { FindPartOpts, FindPartResult } from './parts/findPart';
import type { StandardParts } from './parts/standardParts';
import type { PartRequest, StackRequest } from './parts/familyTable';
import type { InsertRequest, InsertResult } from './parts/holeInsert';
import type { PlacedStack } from './parts/placePart';
import type { FromDXFOptions, FromSVGOptions } from './parts/fromVectorFormats';
import type { ShapeList } from './selection/shapeList';
import type { MaterializeOpts } from './sdf/materialize';
import type { SdfField } from './sdf/index';
import type { FaceLabelsMap } from '../shared/intent/featureRecord';
import type { ParamRef, TypedParamRef, Editable } from '../shared/runtime/paramRef';
import type { ParamMetadata } from '../shared/runtime/paramTable';
import type { AssetMetadataInput, AssetPresets } from '../shared/assets/assetSchema';
import { q as queryNamespace } from '../kernel/naming/queryConstructors';
import { makeJointNamespace } from './joints';
import type {
  ClevisJoint,
  ClevisJointOptions,
} from './joints';
import {
  makePrimitiveMethods,
  makeSpringMethod,
  makeSpurGearMethod,
  makeInternalSpurGearMethod,
  makeRingGearAlias,
  makeInternalGearAlias,
  makePlanetaryToothCompatibilityMethod,
  makeExtrudeMethods,
} from './apiShapeMethods';
import { makeParamMethods } from './apiParamMethods';
import { makePartsLib } from './apiPartsLib';
import { makeNurbsSurfaceMethods, makeCurveMethods, makeSweepMethods } from './apiSurfaceMethods';
import { makeModuleNamespaces } from './apiModuleNamespaces';
import { makeCaptureMethods } from './apiCaptureMethods';
import { makeRequirementMethods } from './apiRequirementMethods';
import { makePolygonMethods, type FilletPolygonOptions, type PolygonPoint } from './apiPolygonMethods';
import { makeThreadMethods } from './apiThreadMethods';
import type { IsoThreadInfo, ThreadedRodOptions } from './apiThreadMethods';
import { makePipeMethod, type PipeOptions } from './apiPipeMethods';
import { makeRibMethod, type RibOptions, type RibPoint } from './apiRibMethod';
import {
  makeWeldmentMethods,
  type GussetOptions,
  type StructuralMemberOptions,
  type WeldmentFrameOptions,
  type WeldmentFrameResult,
  type WeldmentMemberSpec,
} from './apiWeldmentMethods';
import { makeSpurGearPairMethod } from './apiSpurGearPair';
import type { SpurGearPair, SpurGearPairOptions } from './spurGearPair';

export interface ApiContext {
  session: CaptureSession;
  /** Absolute directory of the calling `.kcad.ts` script. Used by
   *  `lib.fromSTEP(path)` to resolve relative STEP paths. */
  scriptDir?: string;
}

export interface PartsLib {
  /**
   * Import a STEP file. Length units are normalized to millimetres.
   * Native SolidWorks `.sldprt` files use `fromNativeCAD` instead. Pass
   * `opts.solid` to pick one body from a multi-body file.
   */
  fromSTEP(path: string, opts?: FromStepOptions): Promise<Shape>;
  /**
   * Import a native SolidWorks part through the local cadmpeg converter and
   * the exact STEP B-rep reader. Requires cadmpeg 0.6.12 or newer on PATH, or
   * `KERNELCAD_CADMPEG_BIN` set to its executable. Only `.sldprt` parts are
   * accepted; assemblies and other native CAD formats are refused.
   * `opts.solid` selects one zero-based body from a multi-solid part. This
   * translates geometry, not the source feature history; invalid or
   * non-solid output fails without a mesh fallback.
   */
  fromNativeCAD(path: string, opts?: FromNativeCADOptions): Promise<Shape>;
  /**
   * Import an OCCT native BREP file. Exact analytic surfaces + full topology
   * (no schema translation, no tessellation) — the result is a true B-rep
   * body, so fillet/chamfer/shell/face-queries are all valid on it.
   */
  fromBREP(path: string): Promise<Shape>;
  /**
   * Import an STL mesh (ASCII or binary). The triangles are sewn back into
   * topology and promoted to a solid when they close, so booleans, volume,
   * bbox and export work — but the faces stay planar facets, so operations
   * that need analytic surfaces (fillet on a "curved" edge, canonical face
   * refs, hole detection) will not behave as they do on STEP/BREP input.
   * Prefer `fromSTEP`/`fromBREP` when the source is available.
   *
   * A non-watertight mesh is refused unless `opts.allowOpen` is set. A sealed
   * void (an inward-facing shell inside an outward-facing one) stays a void of
   * the solid around it.
   */
  fromSTL(path: string, opts?: FromSTLOptions): Promise<Shape>;
  /**
   * Import core 3MF mesh objects, including nested component instances made
   * from mesh leaves. Applies component/build transforms and converts declared
   * units to mm, preserving each mesh instance as a separate validated
   * faceted B-rep solid. Production-extension (`p:path`) components in other
   * model parts are resolved. Other required extensions, non-mesh resources,
   * open or non-manifold meshes are refused. A mesh object may contain
   * separate outward-facing solids and inward-facing shells recognized as
   * sealed voids by strict bounds nesting and a point-in-shell test. The
   * resulting B-rep must pass OCCT validity checks. Shell-to-shell triangle
   * intersections are not separately tested. Touching/overlapping outer
   * bounds, nested void bounds, and zero-volume shells are refused.
   */
  from3MF(path: string, opts?: From3MFOptions): Promise<Shape>;
  /**
   * Import a Wavefront OBJ polygon mesh as validated faceted B-rep solids.
   * OBJ has no unit, so coordinates are read as mm. Polygon faces are split
   * into triangles in their own plane, so non-convex n-gons keep their shape;
   * non-planar or self-intersecting polygons are refused. Open, non-manifold
   * and inward-facing meshes are refused, as are point, line and free-form
   * statements. Separate shells and sealed voids follow the 3MF rules.
   */
  fromOBJ(path: string, opts?: FromOBJOptions): Promise<Shape>;
  /** Import a closed ASCII or binary little-endian PLY polygon mesh as validated faceted B-rep solids. */
  fromPLY(path: string, opts?: FromPLYOptions): Promise<Shape>;
  /**
   * Import IGES geometry by tessellating it and sewing the triangles into a
   * validated faceted B-rep solid. Coordinates are converted to mm; open,
   * non-manifold and inward-facing results are refused. Analytic source
   * surfaces, names and assembly relations are not retained. Use STEP/BREP
   * when exact analytic geometry is required. Tessellation is controlled by
   * `linearDeflectionMm` / `angularDeflectionRad`; `maxTriangles` bounds the
   * subsequent B-rep sewing work.
   */
  fromIGES(path: string, opts?: FromIGESOptions): Promise<Shape>;
  /** Import full-detail STL triangles as a display-only body, without BRep sewing. */
  meshFromSTL(path: string): Promise<Shape>;
  /**
   * Import a composite GLB as a display-only body with material groups
   * intact. Node transforms are flattened, glTF Y-up is rotated to kernelCAD
   * Z-up, and each primitive keeps its own PBR material (a PCB assembly keeps
   * solder mask, copper, gold pads and component bodies). Units come from
   * `asset.extras.kernelcad.units`, else a pre-0.17 kernelCAD export keeps its
   * raw millimetres, else the glTF metre default; override with `opts`. The
   * decision is recorded on the shape metadata as `units`, `unitScale` and
   * `unitSource` ('option' | 'extras' | 'legacy-kernelcad' | 'gltf-default').
   * No BRep: booleans, volume and solid exports are unavailable.
   */
  meshFromGLB(path: string, opts?: MeshFromGLBOptions): Promise<Shape>;
  /**
   * Import an ASCII or binary 2D DXF drawing as closed profiles. Binary DXF
   * group codes and typed values are decoded before the shared profile parser.
   *
   * Returns `Sketch[]` ALWAYS — largest enclosed area first — because a
   * drawing routinely holds an outline plus its holes, and nothing in the
   * file says which loop is which. Chain `.extrude(d)` on the one you want:
   * `const [outline, ...holes] = await lib.fromDXF('plate.dxf')`.
   *
   * Reads LINE, ARC, CIRCLE, planar ELLIPSE, LWPOLYLINE, POLYLINE, closed
   * planar HATCH boundaries (polyline paths, or edge paths of line,
   * circular-arc, elliptic-arc and spline edges), and clamped continuous
   * planar SPLINE entities with control points and knots. HATCH bulges and
   * arc edges map to exact arcs, elliptic-arc and spline edges to exact NURBS.
   * An omitted HATCH spline control-point weight defaults to 1.
   * Straight 3D POLYLINE vertices must lie at Z = 0 in model space or in
   * their block definition. Flat INSERTs place block polylines in world XY.
   * A triangular or quadrilateral SOLID becomes one profile if its corners
   * lie in XY and its thickness is zero. Both Z normals are supported.
   * A multi-path HATCH keeps its declared holes, so each filled area is ONE
   * sketch with its inner paths as holes. Partial elliptic arcs with
   * off-axis endpoints are resolved by boundary closure. Ambiguous arcs,
   * fit-point-only spline edges, crossing and out-of-plane hatches are refused.
   * Zero-elevation HATCH boundaries support both Z normals. A -Z normal
   * reflects the stored profile across world X = 0, including curved holes.
   * Full and partial planar ellipses and supported splines are exact rational
   * NURBS geometry; periodic and unclamped knot vectors are clamped exactly.
   * A cubic SPLINE with fit points only is interpolated through its fit
   * points and end tangents; a closed one without end tangents becomes a C2
   * periodic cubic. Nonplanar ellipses, non-cubic fit-point-only,
   * discontinuous and nonplanar splines are refused with an entity and line
   * diagnostic.
   * INSERT block references (nested, and MINSERT grids) are expanded with
   * their base point, insertion point, rotation and scale; an arc under a
   * non-uniform block scale becomes an exact rational elliptical arc.
   * External-reference blocks are refused.
   * `$INSUNITS` sets scale; absent or Unitless means mm.
   */
  fromDXF(path: string, opts?: FromDXFOptions): Promise<Sketch[]>;
  /**
   * Import an SVG drawing as closed profiles. Same `Sketch[]` contract as
   * `fromDXF`.
   *
   * SVG's Y axis points down and is reflected about the viewBox top so the
   * profile lands upright in positive Y. Scale comes from `viewBox` plus a
   * physically-dimensioned `width`; without one a user unit is a CSS pixel
   * (1/96 in). Lines, circular arcs, Béziers and ellipses (`<ellipse>`,
   * non-circular `A` arcs, elliptical `<rect>` corners) are exact; nothing is
   * chord-approximated. DXF planar ELLIPSE entities also use exact rational
   * NURBS geometry.
   */
  fromSVG(path: string, opts?: FromSVGOptions): Promise<Sketch[]>;
  findPart(query: string, opts?: FindPartOpts): Promise<FindPartResult>;
  fetchPart(idOrQuery: string, opts?: FetchPartOpts): Promise<Shape>;
  /** One call for every fastener family. Builds an envelope when no STEP file is present. */
  part(request: PartRequest): Promise<Shape>;
  /** Socket head, washer under the head, and for mode 'bolt' a washer and nut on the far side. */
  stack(request: StackRequest): Promise<PlacedStack>;
  /**
   * Hole-driven fastening. Reads the bores that already exist in `shape`,
   * sizes the thread from the hole diameter (ISO 273 clearance), covers every
   * similar hole (patterns included) and cuts the seat the family needs.
   * Returns the shape with seats applied plus one placed stack per hole.
   */
  insert(shape: Shape, request: InsertRequest): Promise<InsertResult>;
  standard: StandardParts;
}

export interface FaceLabelOpts {
  faceLabels?: FaceLabelsMap;
}

/** opts for the primitive `extrudeRect` / `extrudeCircle` / `extrudePolygon` /
 *  `extrudeRoundedRect` builders: face labels plus an optional total twist. */
export interface ExtrudeOpts extends FaceLabelOpts {
  /** Total twist in degrees applied from bottom to top (number or ParamRef).
   *  The profile rotates about the profile origin as it sweeps, so a profile
   *  that does not touch the origin changes its bounding box. Defaults to 0
   *  (straight extrude). Unknown option keys throw `feature.invalid-args`. */
  twistAngle?: Editable<number>;
  /** Extrusion axis for `extrudeRoundedRect`: 'z' (default) keeps the
   *  profile in XY and sweeps +Z; 'x' places width along Y / height along Z
   *  and sweeps +X; 'y' places width along X / height along Z and sweeps +Y.
   *  Saves a rotate() chain when building wings, cockpit plates, etc. */
  axis?: 'x' | 'y' | 'z';
}

/** W2.2: opts for `sheetMetal(profile, opts)`. The kernel does not bake
 *  material tables; the agent picks `kFactor` per material/thickness. */
export interface SheetMetalOpts {
  /** Sheet thickness in mm. Drives extrude depth of the base body.
   *  Must be a positive finite number (or ParamRef<number>). */
  thickness: Editable<number>;
  /** K-factor — neutral-axis offset ratio in [0, 1]. Typical mild-steel /
   *  aluminum values are 0.33–0.45. */
  kFactor: Editable<number>;
  /** Standard face-labels map. */
  faceLabels?: FaceLabelsMap;
}

export interface SdfNamespace {
  sphere(radius: number): SdfField;
  box(size: Vec3): SdfField;
  cylinder(radius: number, height: number): SdfField;
  torus(majorR: number, minorR: number): SdfField;
  smoothBlend(a: SdfField, b: SdfField, k: number): SdfField;
  materialize(field: SdfField, opts?: MaterializeOpts): Shape;
  /** Bind an SdfField by name on the session, so the `evaluate_sdf` MCP tool
   *  can sample it after the script returns. Used by agents who want to probe
   *  field values before (or after) calling the expensive `sdf.materialize`. */
  bind(name: string, field: SdfField): void;
}

export interface KernelCadApi {
  /**
   * Axis-aligned box. Default (`centered` omitted/false): corner at the
   * origin, spans [0,x]×[0,y]×[0,z]. `centered: true` centres ALL THREE axes
   * on the origin, so Z spans -z/2..+z/2 (unlike `cylinder`, whose bottom
   * stays on z = 0).
   *
   * @example Cavity from z = floor in a corner-origin base:
   *   base.subtract(box(x - 2*wall, y - 2*wall, z, true).translate(x/2, y/2, floor + z/2))
   */
  box(x: Editable<number>, y: Editable<number>, z: Editable<number>, centered?: boolean, opts?: FaceLabelOpts): Shape;
  /** Z-axis cylinder, centred on the Z axis in X/Y, bottom on the XY plane
   *  (spans z = 0..h). No `centered` flag: `.translate(0, 0, -h/2)` to centre. */
  cylinder(h: Editable<number>, r: Editable<number>, segments?: number, opts?: FaceLabelOpts): Shape;
  /** Sphere centred on the origin (all three axes). */
  sphere(r: Editable<number>, opts?: FaceLabelOpts): Shape;
  /**
   * Solid torus centered on world origin, axis along world +Z.
   *
   * Built via `path().circle(majorR, 0, minorR).revolve()` — a polyline
   * approximation of the minor-radius profile revolved 360° about Z.
   * Surfaced 2× in agent-eval (eyebolt + others): there was no
   * convenience primitive for this canonical rotational shape; agents
   * emitted trig in TS to build the polyline circle by hand.
   *
   * @param majorR distance from world origin to profile center
   * @param minorR profile circle radius
   * @param segments profile polyline segments (default 48)
   */
  torus(majorR: number, minorR: number, segments?: number): Shape;
  /**
   * Build a physical helical spring as a swept circular wire along a helix.
   * Default axis is +Z; use axis 'X' for Anglepoise-style balance springs
   * along lamp arms.
   */
  spring(opts: SpringOptions): Shape;
  /**
   * Solid circular pipe along a polyline. Corners become tangent circular
   * bends (`opts.bendRadius` defaults to 1.5 × `radius`). Built with OCCT
   * `BRepOffsetAPI_MakePipe` on exact line and arc edges — cylinders and
   * torus segments, few faces, cheap to boolean. Use this for dressed
   * cables and hose runs instead of `circle().sweep(points, { spine: 'smooth' })`
   * (a B-spline pipe-shell that is expensive to evaluate) or a chain of
   * overlapping cylinders.
   *
   * This is not `tube()`: no name, no wall/bore, no `tubeSpec` manufacturing
   * rules, and no ports. `bendRadius` is the centreline radius and must
   * exceed `radius`; every straight between corners must be long enough
   * for the bends (same centreline geometry as `tube()` paths). A
   * non-object `opts` or an unknown option key throws `feature.invalid-args`.
   */
  pipe(points: Vec3[], radius: number, opts?: PipeOptions): Shape;
  /**
   * Build an involute spur gear as ONE manifold solid: the tooth is generated
   * by the standard basic rack (true involute above the base circle, trochoid
   * root fillet, correct undercut below ~17 teeth at 20°). Axis +Z, face from
   * z = 0 to z = faceWidth, tooth 0 centred on +X.
   *
   * Two gears of equal module and pressure angle mesh at centre distance
   * m(z1 + z2)/2. Place the second gear at +X and rotate it by 180/z2 degrees
   * when z2 is even (0 when odd) so a tooth space faces the first gear.
   */
  spurGear(opts: SpurGearOptions): Shape;
  /**
   * External spur pair at centre distance (m1·z1 + m2·z2)/2, phased so a
   * tooth space faces the driver. `ratio` is ω_driven/ω_driver and is
   * negative. The assembly carries revolute mates, a couple at that ratio,
   * and a gear-pair transmission. `toothInterference` reports exact BREP
   * clearance and common volume over sampled poses, refines beside the
   * minimum, and measures the pitch-circle backlash. A common volume
   * strictly above `interferenceVolumeFloorMm3` (0.001 mm³) sets
   * `anyInterference` and sets `minClearanceMm` to 0. A smaller positive
   * volume does not. Zero-volume contact (common volume 0 and distance 0)
   * sets `minClearanceMm` to 0 while `anyInterference` stays false. The
   * 0.001 mm³ floor is a fixed absolute volume for every module and face
   * width: overlap volume is the transverse area times the face width, and
   * similar teeth grow that area with the square of the module. Those
   * clearance aggregates do not prove the gaps
   * between samples. `withGeneratingCut`
   * is opt-in: it subtracts a discrete union of the driver over one tooth
   * and repeats that space at tooth pitch. The default teeth stay the
   * involute profile. Geometry only — not strength.
   */
  spurGearPair(opts: SpurGearPairOptions): SpurGearPair;
  /**
   * Build an involute INTERNAL / ring gear as ONE manifold solid: outer rim
   * disk minus a bore whose flanks are the external spur profile mirrored
   * through the pitch circle. Axis +Z, face from z = 0 to z = faceWidth.
   * `rimThickness` (default 2.5·module) is radial stock outside the root.
   * Aliases: `ringGear`, `internalGear`. Pair with external planets at centre
   * distance m(Zring − Zplanet)/2. For a planetary stage enforce
   * `planetaryToothCompatibility({ sunTeeth, planetTeeth, ringTeeth })`
   * so Zring = Zsun + 2·Zplanet.
   */
  internalSpurGear(opts: InternalSpurGearOptions): Shape;
  /** Alias of {@link KernelCadApi.internalSpurGear}. */
  ringGear(opts: InternalSpurGearOptions): Shape;
  /** Alias of {@link KernelCadApi.internalSpurGear}. */
  internalGear(opts: InternalSpurGearOptions): Shape;
  /**
   * Validate coaxial planetary tooth counts: Zring must equal Zsun + 2·Zplanet.
   * Throws `feature.invalid-args` when the pitch circles cannot meet.
   */
  planetaryToothCompatibility(opts: PlanetaryToothCompatibilityOpts): void;
  /**
   * Resolve an ISO metric thread designation. `'M6'` takes the ISO 261
   * coarse pitch (M1–M64 table); `'M6x0.75'` sets the pitch and works for
   * any size (`'M70x4'` for a jar neck). Returns the canonical `spec`,
   * `diameter`, `pitch`, `coarse` / `standard` flags, `pitchDiameter`,
   * `minorDiameter` (D1, the nut bore), `tapDrill` (D − P) and
   * `threadDepth`. Pure data — no geometry.
   */
  isoThread(spec: string): IsoThreadInfo;
  /**
   * ISO 261 coarse thread for a diameter in mm. `12` → M12×1.75.
   * `kind: 'tap_drill'` matches D − P (`5` → M6). `kind: 'auto'` tries
   * nominal (0.05 mm) then tap drill (0.1 mm). A clearance bore is refused.
   */
  metricThreadFromDiameter(
    diameterMm: number,
    opts?: { kind?: 'nominal' | 'tap_drill' | 'auto'; toleranceMm?: number },
  ): IsoThreadInfo;
  /**
   * A real ISO metric EXTERNAL thread: 60° basic profile, right-hand, axis
   * +Z from z = 0 to z = `length`, ridge centre crossing +X at every
   * z = k·pitch (so a `threadedHole` whose entry face sits at a whole number
   * of pitches mates in phase). Built as ONE screw sweep of the thread's
   * transverse section, so it is a valid solid that unions, subtracts and
   * exports STEP. `chamfer: true` adds 45° ends down to the root (one extra
   * boolean). `cosmetic: true` returns a plain major-diameter cylinder
   * carrying the thread spec as metadata. `clearance` takes play off the
   * external thread (FDM fits).
   */
  threadedRod(opts: ThreadedRodOptions): Shape;
  /**
   * A 3D Bézier curve through its control polygon: 3 points = quadratic,
   * 4 = cubic (up to 26). Returns a `Curve3D` (same as
   * `nurbsCurve(points, { degree: points.length - 1 })`), usable as a
   * `variableSweep` spine or sampled into a sweep rail:
   * `profile.sweep(bezier(pts).sample(64), { spine: 'smooth' })`.
   */
  bezier(points: Vec3[]): Curve3D;
  extrudeRect(w: Editable<number>, h: Editable<number>, height: Editable<number>, opts?: ExtrudeOpts): Shape;
  extrudeCircle(r: Editable<number>, height: Editable<number>, opts?: ExtrudeOpts): Shape;
  extrudePolygon(points: Array<[Editable<number>, Editable<number>]>, depth: Editable<number>, opts?: ExtrudeOpts): Shape;
  extrudeRoundedRect(width: Editable<number>, height: Editable<number>, radius: Editable<number>, depth: Editable<number>, opts?: ExtrudeOpts): Shape;
  /**
   * Round every corner of a closed 2D polygon with tangent arcs. Returns
   * points for `extrudePolygon` / the prism helpers. Radius is clamped per
   * corner to half the shorter adjacent edge; CW and CCW winding both work.
   * `segments` is the only option; a positional count, an unknown key or a
   * non-finite `segments` raises `feature.invalid-args`.
   */
  filletPolygon(points: readonly PolygonPoint[], radius: number, opts?: FilletPolygonOptions): [number, number][];
  /**
   * Side-view mask prism: polygon points are (station s, height z), extruded
   * through Y from -halfY to +halfY (default 1200). The polygon lies on the
   * XZ plane, so the shape reads like a side elevation.
   */
  prismSide(points: readonly PolygonPoint[], halfY?: number): Shape;
  /** Side-view mask prism on one side only: Y spans y0..y1 (y1 > y0). */
  prismSideY(points: readonly PolygonPoint[], y0: number, y1: number): Shape;
  /** Front-view mask prism: points are (Y, Z), extruded along X from x0..x1. */
  prismFront(points: readonly PolygonPoint[], x0: number, x1: number): Shape;
  /** Plan-view mask prism: points are (X, Y), extruded along Z from z0..z1. */
  prismPlan(points: readonly PolygonPoint[], z0: number, z1: number): Shape;
  /** Build a constant-thickness vertical rib from an open XY centerline and fuse it to a base shape. */
  rib(base: Shape, centerline: readonly RibPoint[], opts: RibOptions): Shape;
  union(...shapes: Shape[]): Shape;
  assembly(name?: string): Assembly;

  // Slice-3 symbolic params (replaces slice-1's number-returning param()).
  // See spec §E.1, §E.2. Numeric and boolean params return a ParamRef with
  // symbolic AST arithmetic (numbers only). A choice param (defaultValue is
  // a string AND `meta.choices` is given) or a plain string param (no
  // `choices`) returns a TypedParamRef instead: `.value` reads the current
  // value eagerly — see spec 2026-09-14-typed-script-params-design.md §2 for
  // why choice/string don't propagate symbolically.
  param(name: string, defaultValue: number, meta?: ParamMetadata): ParamRef<number>;
  param(name: string, defaultValue: boolean, meta?: ParamMetadata): ParamRef<boolean>;
  param<C extends string>(
    name: string,
    defaultValue: C,
    meta: ParamMetadata & { choices: readonly C[] },
  ): TypedParamRef<C>;
  /** Colour param: a '#rgb' / '#rrggbb' default (and no `choices`). The value
   *  is '#rrggbb'; pass the ref straight to `.color()` or `.finish(t, { color })`. */
  param(name: string, defaultValue: `#${string}`, meta?: ParamMetadata): TypedParamRef<`#${string}`>;
  param(name: string, defaultValue: string, meta?: ParamMetadata): TypedParamRef<string>;
  params<R extends Record<string, number | boolean>>(decl: R): { [K in keyof R]: ParamRef<R[K]> };
  params<D extends Record<string, BatchParamDeclaration>>(decl: D): { [K in keyof D]: BatchParamRef<D[K]> };
  /** Set validated, asset-facing metadata; the content licence defaults to CC-BY-4.0. */
  meta(metadata: AssetMetadataInput): void;
  /** Declare named presets as maps of knob overrides. */
  presets(presets: AssetPresets): void;
  /** Declare named parameter sets. An assembly picks one with `instance`. */
  configurations(sets: Readonly<Record<string, Readonly<Record<string, number | boolean | string>>>>): void;
  /** Publish the part solid and its numeric connector frames. Returns `shape`. */
  definePart(part: { shape: Shape; connectors?: Readonly<Record<string, unknown>> }): Shape;

  path(): PathBuilder;
  /**
   * Helix rail for `Sketch.sweep`. `radius`, `pitch`, `turns` and `startAngle`
   * accept ParamRefs: the points are sampled from the current values and the
   * rail remembers the symbolic dimensions, so a sweep along it follows param
   * changes, and `sweep(rail, { spine: 'helix' })` can build the exact helix.
   */
  helix(opts: EditableHelixOptions): RailPoint[];
  /**
   * Pre-select edges by EdgeQuery. Returns a `ShapeList` — still an
   * `EdgeSegment[]` everywhere one is expected, plus the selector algebra
   * (`sortBy` / `groupBy` / `filterBy` / `filterByPosition` / `sortByDistance`
   * and the `first` / `last` / `at` / `take` accessors).
   */
  selectEdges(shape: Shape, query?: EdgeQuery): Promise<ShapeList<EdgeSegment>>;
  selectEdge(shape: Shape, query: EdgeQuery): Promise<EdgeSegment>;
  /**
   * Wrap any array of topology query results in a `ShapeList` so the selector
   * algebra applies — face summaries, `Query.evaluate(scene)` results, or a
   * hand-assembled list. `selectEdges` already returns one.
   */
  select<T>(items: Iterable<T>): ShapeList<T>;

  /** Parts library — STEP-import + (future) parametric component wrappers. */
  lib: PartsLib;

  /**
   * W1.3: Build a NURBS surface from an explicit control net + degree.
   * Returns a `Surface` peer to `Shape`. Use `.thicken(t)` to get a
   * closed solid, or `.toShape()` to get a zero-volume single-face shell.
   *
   * `weights` are honored: when supplied, the surface is built rational
   * (OCCT `Geom_BSplineSurface_2`), so exact circles/cylinders/spheres/
   * conics are representable. Omit `weights` for a non-rational surface.
   */
  nurbsSurface(opts: {
    controls: Vec3[][];
    weights?: number[][];
    degree: { u: number; v: number };
    knots?: { u: number[]; v: number[] };
    periodic?: { u: boolean; v: boolean };
  }): SurfaceProxy;

  /**
   * W1.3: Skin a NURBS surface through a sequence of Sketch sections in
   * order. Each section's lifted profile becomes a transverse cross-section
   * of the resulting surface. Returns a `Surface` peer to `Shape`.
   */
  surfaceFromCurves(sections: Sketch[]): SurfaceProxy;

  /**
   * NURBS Slice B: a 3D parametric curve specified by an explicit
   * `Geom_BSplineCurve` control net. `degree` defaults to 3 (cubic). Pass
   * `weights` for a rational curve, `knots` for a custom knot vector
   * (otherwise clamped-uniform is generated). Returns a `Curve3D` peer.
   *
   * The curve lowers to a `TopoDS_Edge` and is consumed by `variableSweep`
   * (spine input) and — in later slices — `surfaceFromBoundary`. The proxy
   * also exposes synchronous `sample` / `pointAt` / `tangentAt` / `length`.
   */
  nurbsCurve(
    controlPoints: Vec3[],
    opts?: { degree?: number; weights?: number[]; knots?: number[]; closed?: boolean },
  ): Curve3D;

  /**
   * NURBS Slice B: Catmull-Rom convenience that interpolates the supplied
   * points through a cubic NURBS curve. Returns a `Curve3D`. Equivalent to
   * `nurbsCurve(controlNet, { degree: 3 })` after a Catmull-Rom-to-Bezier
   * conversion; see implementation comments for the formula.
   */
  spline3d(
    points: Vec3[],
    opts?: { tension?: number; closed?: boolean },
  ): Curve3D;

  /**
   * NURBS Slice C: quintic Hermite transition curve between two endpoints
   * with prescribed tangent and (optional) curvature on each side. Returns
   * a degree-5 `Curve3D` (6-control-point Bezier under a clamped-uniform
   * knot vector).
   *
   * Use this to build a G2 blend curve between two existing curves — sample
   * each neighbour's `pointAt(t)`, `tangentAt(t)` (and, if the neighbour is
   * itself a `Curve3D`, its second-derivative for G2; otherwise omit
   * `curvature` to fall back to G1).
   *
   * Throws `KernelError` on non-finite inputs or a zero-magnitude tangent;
   * the curve3d record is not registered in that case.
   */
  hermiteG2(a: HermiteEndpoint, b: HermiteEndpoint): Curve3D;

  /**
   * Infer end frames from two Curve3Ds and emit a degree-5 Hermite blend.
   * Same geometry as `a.bridge(b, opts)`.
   */
  curveBridge(
    a: Curve3D,
    b: Curve3D,
    opts: { continuity: 'G1' | 'G2'; ends?: 'end-start' | 'end-end' | 'start-start' | 'start-end'; tension?: number },
  ): Curve3D;

  /**
   * Exact surface–surface (or face–face) intersection via OCCT
   * `BRepAlgoAPI_Section`. Returns one Curve3D per section edge.
   */
  surfaceIntersection(
    a: Shape | SurfaceProxy,
    b: Shape | SurfaceProxy,
  ): Promise<Curve3D[]>;

  /**
   * NURBS Slice B: multi-section sweep. Sweeps each `section.profile` along
   * the `spine`, blending between sections at the section's `t ∈ [0, 1]`
   * spine parameter. Lowers to `BRepOffsetAPI_MakePipeShell` (direct OCCT —
   * no replicad wrapper).
   *
   * `spine` accepts a `Curve3D`, a planar `Sketch` (its lifted wire is used
   * as the rail), or a `Vec3[]` (auto-converted to a `nurbsCurve` of degree
   * `min(3, points.length - 1)`).
   *
   * Sections must be strictly increasing in `t`; the first section MUST sit
   * at `t = 0` and the last at `t = 1`. Intermediate sections in `(0, 1)`
   * are supported: the lowerer subdivides the spine at each station so the
   * profile anchors to a real spine vertex. `t` is the spine's normalized
   * curve parameter (the same mapping as `Curve3D.pointAt`), not normalized
   * arc length. Continuity defaults to `'C1'`.
   */
  variableSweep(
    spine: Curve3D | Sketch | Vec3[],
    sections: Array<{ t: number; profile: Sketch }>,
    opts?: { closed?: boolean; continuity?: 'C0' | 'C1' | 'C2' },
  ): Shape;

  /**
   * NURBS Slice C: build the shipped filling surface: one NURBS face through
   * a closed loop of 3 or more boundary curves. Pass the curves in exact loop
   * (walk) order; each curve must start where the previous one ends, and the
   * last must end where the first starts. Adjacent endpoints must coincide
   * within 1e-6 mm (the kernel emits
   * `feature.surface-from-boundary.corner-mismatch` otherwise). Four curves
   * keep the historical bottom/right/top/left order; a triangle is three
   * curves, a pentagon five, and so on.
   *
   * `opts.continuity` is either a single grade applied to every edge, or an
   * array with one grade per curve. Maps to OCCT's `GeomAbs_C0/C1/C2` on
   * `BRepOffsetAPI_MakeFilling.Add_1(edge, order, true)`. `opts.sampling`
   * controls `NbPtsOnCur` (defaults to 15 at lower time).
   *
   * Returns a `Surface` peer to `Shape`. Use `.thicken(t)` to get a closed
   * solid, or `.toShape()` to wrap as a zero-volume single-face shell.
   */
  surfaceFromBoundary(
    curves: Curve3D[],
    opts?: {
      continuity?: 'C0' | 'C1' | 'C2' | ('C0' | 'C1' | 'C2')[];
      sampling?: number;
    },
  ): SurfaceProxy;

  /**
   * NURBS Slice E: stitch N surfaces into a shell or closed solid.
   * Lowers to OCCT `BRepBuilderAPI_Sewing` (Task 5). Returns a `Shape` so
   * the result flows directly into boolean ops, export, and fillet pipelines.
   *
   * Edges within `opts.tolerance` mm of each other are stitched together.
   * If `opts.requireClosed` is true and the result is still an open shell
   * at lower time, the lowerer emits `feature.surface-sew.open-shell`
   * (severity 'error') instead of returning a partial solid.
   * Unknown option keys and non-object option bags throw
   * `feature.invalid-args` instead of silently using the defaults.
   *
   * @throws KernelError('feature.invalid-args') if `surfaces` is not an
   *  array of at least 1 Surface or `opts` is malformed.
   */
  sew(
    surfaces: SurfaceProxy[],
    opts?: { tolerance?: number; requireClosed?: boolean },
  ): Shape;

  /** 2D sketch primitives namespace. Currently: `sketch.text(content, opts)`. */
  sketch: SketchModule;

  /**
   * W2.2: Build a sheet-metal body from a closed planar Sketch. Reuses the
   * sketch→extrude pipeline at depth = `thickness`; tags the record as
   * `kind: 'sheetMetal'` so the lowerer threads sheet-metal canonical face
   * labels and stores `kFactor` for downstream `.bend()` math.
   *
   * Bend-allowance math (K-factor approximation, used by `.bend()`):
   *   `BA = (π · |angle_deg| / 180) · (kFactor · thickness + radius)`
   *
   * Slice-1 limits: planar profile only; `radius >= 0.5 · thickness` for
   * reliable sewing; flatten-pattern supports <= 2 bends.
   */
  sheetMetal(profile: Sketch, opts: SheetMetalOpts): Shape;

  /** Brand a string as a font filesystem path (TTF). Use with sketch.text({ font: fontPath('/path/to/font.ttf') }). */
  fontPath(p: string): FontPath;

  /**
   * Query DSL constructor namespace (Slice Q). `q.face(...)`, `q.edge(...)`,
   * `q.union(...)`, etc. build a lazy `Query<T>` value that resolves at
   * consume-time against a `QueryScene`. Inside `.kcad.ts` scripts the
   * namespace is also reachable as `kc.q.*` for prose-doc continuity.
   *
   * See `src/agent/skills/kernelcad-features/SKILL.md` (Query selectors)
   * and the Query DSL cookbook snippets Q-S1..Q-S6 for usage patterns.
   */
  q: typeof queryNamespace;

  /** SDF authoring namespace (W2.3). Primitives + smoothBlend + materialize.
   *  `sdf.materialize(field)` returns a standard `Shape` of kind 'sdfMaterialize'
   *  that flows through booleans/fillets/exports. The bare `'sdf'` FeatureKind
   *  is a reservation marker for slice-2+ (TPMS / voronoi) and is not lowered. */
  sdf: SdfNamespace;

  /**
   * Slice A: overlay a reference image on a plane for tracing or design review.
   * The record is virtual — no OCCT geometry is produced; the renderer reads
   * the image directly from the feature graph.
   *
   * Validation errors (missing file, bad format, invalid plane) are pushed as
   * structured diagnostics on the returned handle's record rather than thrown —
   * so agents can inspect and correct them incrementally.
   *
   * @param path   Path to the image file (.png, .jpg, .jpeg, .webp), resolved
   *               relative to the calling .kcad.ts script's directory.
   * @param opts.plane    Plane on which the image is displayed ('xy' | 'xz' | 'yz' | offset-plane).
   * @param opts.anchor   World-space anchor — 'origin' (default) or an explicit Vec3 in mm.
   * @param opts.scale    'fit-bbox' (default) | mm width-number | { width?, height? } in mm.
   * @param opts.opacity  Display opacity in [0, 1]; clamped; default 0.5.
   * @param opts.flipU    Flip image horizontally; default false.
   * @param opts.flipV    Flip image vertically; default false.
   */
  referenceImage(
    path: string,
    opts: {
      plane: PlaneSpec;
      anchor?: 'origin' | [number, number, number];
      scale?: ReferenceImageScale;
      opacity?: number;
      flipU?: boolean;
      flipV?: boolean;
    },
  ): ReferenceImageHandle;

  /**
   * Set the HDRI / IBL lighting environment for the rendered scene. Pass
   * either a built-in preset key or a `.hdr` URL; intensity (default 1.0)
   * scales `envMapIntensity` on all PBR materials, and rotation (degrees,
   * default 0) rotates the env map around the world Y axis.
   *
   * Default behavior (script never calls this) is the existing three-light
   * rig — no env map applied. Multiple calls register multiple records; the
   * last one wins at render time.
   */
  setRenderEnvironment(spec: RenderEnvironmentSpec): RenderEnvironmentHandle;

  /**
   * Override the camera look-at target for setRenderPose / engineering-view
   * renders. Default behavior (no call) is to aim the camera at the bbox
   * centroid; that auto-fit skews when geometry is highly asymmetric (tall
   * pendants, off-centre eyepieces). Pass an explicit (x, y, z) to re-aim.
   *
   * Multiple calls register multiple records; the renderer applies the last
   * one at render time. Validation errors (non-finite coords, negative
   * distance) are stashed on `handle.metadata.diagnostics` rather than
   * thrown — a default-safe record (target = bbox centroid axis-by-axis) is
   * still produced.
   */
  setCameraTarget(x: number, y: number, z: number): CameraTargetHandle;

  /**
   * Override the camera framing distance (mm from target). Convenience wrap
   * over the optional `distance` field on the underlying cameraTarget
   * record — pulls the current camera target (or [0, 0, 0] if no
   * setCameraTarget call has been made) and attaches the supplied distance.
   * Used to push or pull the camera relative to the auto-fit when the
   * extents-projection fit reads too tight or too loose at the chosen
   * pose / aspect.
   */
  setCameraDistance(distance: number): CameraTargetHandle;

  /**
   * Declare an animation timeline for offline MP4 capture. Two forms:
   *
   *   - Legacy sweep: `{ param, from, to, durationMs, fps? }` — ONE
   *     previously-declared `param()` swept linearly.
   *   - Keyframe tracks: `{ name?, tracks, fps? }` — several params on one
   *     shared timeline, each track a list of `{ atMs, value, ease? }` keys.
   *     `ease` applies to the segment ENDING at that key (default 'linear');
   *     outside the keyed span the value holds. A track may instead be an
   *     appearance track `{ target, channel: 'color' | 'emissive', keys }`
   *     with `#rrggbb` key values (stored in `appearanceTracks`).
   *
   * Either way the stored metadata is normalized to the track shape
   * (`AnimationViewMetadata`): keys sorted by atMs, ease defaulted, and
   * `durationMs` = max atMs across all tracks.
   * `scripts/captureAnimationView.mjs` reads the resulting `animationView`
   * virtual record and renders an MP4 by sampling
   * `ceil(durationMs / 1000 * fps)` frames across the timeline — leveraging
   * the per-session mesh cache so each frame's recompute is ~5 ms warm.
   *
   * Every animated param must be declared by a prior `param()` call;
   * malformed tracks/keys throw `KernelError` (`animation.*` codes), key
   * values outside the param's declared range are clamped with a warn.
   * Multiple calls register multiple records; the capture script uses the
   * last one (the later record carries an `animation.view.shadowed` warn
   * naming the records it shadows).
   */
  animationView(spec: AnimationViewSpec): AnimationViewHandle;

  /**
   * Declare printability (design-for-manufacture) gates for the model.
   * Declaration-only: this registers a virtual record (no OCCT geometry).
   * Enforcement runs on every `kernelcad evaluate` / `evaluate_script` once
   * a dfmSpec record is present — declared gates (minimum wall thickness,
   * inter-part clearance, internal-channel topology) fail the evaluation
   * when violated.
   *
   * `process: 'fdm'` adds the FDM printability check (overhangs and
   * bridges relative to `buildDirection`, walls and features relative to
   * `nozzleMm`, bed contact, bed fit on `printer`, and the six-orientation
   * ranking); the gcode export slices in the declared `buildDirection`.
   *
   * `process: 'moulding'` adds the injection-moulding check against the
   * mould `pullDirection` (default '+z'; the halves separate along ±it):
   * faces with less than `minDraftDeg` of draft (default 1°), faces material
   * blocks from releasing (undercuts), walls under `minWallMm` (default 1),
   * the thickest section over `maxWallMm` (default 4, sink / warp), and
   * inside corners sharper than `minRadiusMm` (default 0.5). Quantities it
   * cannot measure are reported as `dfm.moulding.unmeasured`, never passed.
   *
   * At least one of `minWall`, `minClearance`, `channels`, or `process` is
   * required.
   * `includeArticulatedMates: true` also measures non-fastened mate pairs at
   * the declared rest pose; fastened mates stay exempt because their contact
   * is checked separately.
   * Malformed declarations THROW `KernelError` (`feature.invalid-args`)
   * rather than stashing diagnostics — dfmSpec is an enforcement gate, and
   * a silently-disabled gate is worse than a build failure.
   *
   * Multiple calls register multiple records; the last record wins (same
   * convention as `setRenderEnvironment`).
   */
  dfmSpec(spec: DfmSpec): DfmSpecHandle;

  /**
   * Declare a named, kernel-measured requirement. The predicate is authored
   * with the helper globals below and reports into the same `requirements`
   * ledger as `dfmSpec`, `feaStudy.minSafetyFactor` and mechanical intent.
   * Example:
   *
   *   require('bolt-clearance', clearance(faces(bracket, { ofSurfaceType: 'CYLINDER' }), housing).gte(1.0));
   *   require('hole-count', count(faces(plate, { ... })).eq(4));
   *   require('wall-band', volume(body).between(1200, 1800));
   *
   * A requirement without a comparison THROWS (an enforcement gate must not
   * silently disable itself). Each evaluation returns a `requirements` block
   * with status / measured / limit / margin and the S1 fingerprints of the
   * selections involved.
   */
  require(name: string, predicate: RequirementPredicate): void;

  /** Minimum surface-to-surface distance between two selections, mm. */
  clearance(a: unknown, b: unknown): RequirementPredicate;
  /** Distance between two selections, mm. */
  distance(a: unknown, b: unknown): RequirementPredicate;
  /** Mass of a selection in kg (default 1000 kg/m^3). */
  mass(selection: unknown): RequirementPredicate;
  /** Volume of a selection in mm^3. */
  volume(selection: unknown): RequirementPredicate;
  /** Bounding-box size of a selection in mm; chain `.within({ x, y, z })`. */
  bbox(selection: unknown): RequirementPredicate;
  /** Centre of mass in mm; chain `.within(bands)` or `.between(lo, hi)`. */
  centerOfMass(selection: unknown): RequirementPredicate;
  /** Number of resolved faces/edges in a selection. */
  count(selection: unknown): RequirementPredicate;
  /** Largest inner-loop (hole) count across the selected faces. */
  innerLoops(selection: unknown): RequirementPredicate;
  /** Angle between two selections' directions, degrees. */
  angle(a: unknown, b: unknown): RequirementPredicate;
  /** Two selections share an axis. */
  concentric(a: unknown, b: unknown): RequirementPredicate;
  /** Two selections are coplanar. */
  coplanar(a: unknown, b: unknown): RequirementPredicate;
  /** Select all faces of `shape` matching `query` (default: every face). */
  faces(shape: Shape, query?: import('../shared/intent/queryTypes').FaceQuery): RequirementSelectionHandle;
  /** Select all edges of `shape` matching `query` (default: every edge). */
  edges(shape: Shape, query?: EdgeQuery): RequirementSelectionHandle;

  /**
   * Bent tube between two ends: straight legs joined by constant-radius
   * bends, built as one hollow solid in assembly space. `from` / `to` are
   * `part.port(name)` or `{ point, axis? }`; `via` lists the corner points in
   * order. `bendRadius` is the centreline radius; `od` defaults to the port
   * size. Add the returned Shape to the assembly with `asm.part(name, shape)`
   * and no `at`. Malformed input throws `feature.invalid-args` with a
   * `tube.*` message prefix.
   */
  tube(name: string, opts: TubeOptions): Shape;

  /**
   * Declare the bending and clearance rules every `tube()` in the script
   * must meet. `systems` overrides the bend and straight rules for the tubes
   * of one fluid system. Virtual record; malformed input throws
   * `feature.invalid-args` (an enforcement gate must not be silently disabled).
   */
  tubeSpec(spec: TubeSpec): { id: FeatureId; metadata: TubeSpecMetadata };

  /**
   * Extrude a standard structural profile (square/rect/round tube, angle,
   * C-channel, flat bar) along a 3D centerline `from -> to` with optional up
   * orientation, extensions, and half-space end trim planes.
   */
  structuralMember(from: Vec3, to: Vec3, opts: StructuralMemberOptions): Shape;

  /**
   * Build a structural weldment frame from member centerlines, automatically
   * detecting shared corners and T-junctions for miter or butt trimming and
   * returning individual members, a cut list, and a combined Shape.
   */
  weldmentFrame(
    members: readonly WeldmentMemberSpec[],
    opts?: WeldmentFrameOptions,
  ): WeldmentFrameResult;

  /**
   * Triangular structural corner gusset plate anchored at `corner`, spanning
   * `legA` along `dirA` and `legB` along `dirB`, with optional inner-corner
   * weld relief and tip chamfer.
   */
  gusset(corner: Vec3, dirA: Vec3, dirB: Vec3, opts: GussetOptions): Shape;

  /**
   * Mechanism-delivery joint helpers.
   *
   * `joint.clevis({ parentBody, childBody, axis, pivotParent, ... })` builds
   * the canonical revolute-joint hardware (two fork plates on the parent,
   * one tongue on the child, a pin drilled through both knuckles) guaranteed
   * correct by construction: bridge tabs outside the tongue's swing
   * envelope, pivot lifted by max rotated-tongue reach, the through-hole
   * drilled in ONE pass after fork/tongue are unioned into their parts, and
   * the pin cap heads flush against the outer fork faces. Returns the
   * parent/child geometry to assign back to each part's `Shape` plus the
   * parent/child connector specs (origin + axis) ready to feed into
   * `partRef.connector(name, { type: 'axis', origin, axis })` + the
   * `arm.mate(..., 'revolute', ...)` call.
   *
   * Use this primitive INSTEAD of hand-rolling forks/tongues/pins from
   * `box`/`cylinder`/`union` — hand-rolled clevises are the leading cause
   * of mechanism-delivery failures (see `kernelcad-kinematic` SKILL.md
   * "Mechanism delivery — non-bypassable").
   */
  joint: {
    clevis(opts: ClevisJointOptions): ClevisJoint;
  };
}

type BatchParamOptions = { default: number | boolean | string } & ParamMetadata;
type BatchParamDeclaration = number | boolean | BatchParamOptions;
type BatchParamDefault<T> = T extends { default: infer V } ? V : T;
type BatchParamRef<T> = BatchParamDefault<T> extends number
  ? ParamRef<BatchParamDefault<T>>
  : BatchParamDefault<T> extends boolean
    ? ParamRef<BatchParamDefault<T>>
    : BatchParamDefault<T> extends string
      ? TypedParamRef<BatchParamDefault<T>>
      : never;

export interface SpringOptions {
  length: number;
  coilRadius: number;
  wireRadius: number;
  turns: number;
  axis?: 'X' | 'Y' | 'Z';
  pointsPerTurn?: number;
  endStyle?: 'open' | 'closed';
  segments?: number;
}

export interface SpurGearOptions {
  /** Module m in mm (pitch diameter = m · teeth). */
  module: Editable<number>;
  /** Tooth count, integer in [6, 400]. */
  teeth: Editable<number>;
  /** Face width (extrude depth) in mm. */
  faceWidth: Editable<number>;
  /** Pressure angle in degrees, default 20. */
  pressureAngle?: Editable<number>;
  /** Optional through-bore diameter in mm. */
  bore?: Editable<number>;
  /** Circular backlash in mm at the pitch circle of a pair built with the
   *  same value (each gear thins its tooth by half). Default 0.05 · module. */
  backlash?: Editable<number>;
}

export interface InternalSpurGearOptions {
  /** Module m in mm (pitch diameter = m · teeth). */
  module: Editable<number>;
  /** Tooth count, integer in [6, 400]. */
  teeth: Editable<number>;
  /** Face width (extrude depth) in mm. */
  faceWidth: Editable<number>;
  /** Pressure angle in degrees, default 20. */
  pressureAngle?: Editable<number>;
  /** Circular backlash in mm at the pitch circle. Default 0.05 · module. */
  backlash?: Editable<number>;
  /** Radial rim stock outside the internal root circle. Default 2.5 · module. */
  rimThickness?: Editable<number>;
  /** Profile shift coefficient x. v1 only accepts 0 / omitted. */
  profileShift?: Editable<number>;
}

export interface PlanetaryToothCompatibilityOpts {
  sunTeeth: Editable<number>;
  planetTeeth: Editable<number>;
  ringTeeth: Editable<number>;
}

/** `helix()` options as scripts pass them: dimensions may be ParamRefs. */
export interface EditableHelixOptions {
  radius: Editable<number>;
  pitch: Editable<number>;
  turns: Editable<number>;
  axis?: 'X' | 'Y' | 'Z';
  pointsPerTurn?: number;
  startAngle?: Editable<number>;
}

export function createModelingApi(ctx: ApiContext): KernelCadApi {
  const { session } = ctx;
  const api: KernelCadApi = {
    ...makePrimitiveMethods(session),
    spring: makeSpringMethod(session, () => api),
    pipe: makePipeMethod(session),
    spurGear: makeSpurGearMethod(session, () => api),
    spurGearPair: makeSpurGearPairMethod(session, () => api),
    internalSpurGear: makeInternalSpurGearMethod(session, () => api),
    ringGear: makeRingGearAlias(() => api),
    internalGear: makeInternalGearAlias(() => api),
    planetaryToothCompatibility: makePlanetaryToothCompatibilityMethod(session),
    ...makeThreadMethods(session, () => api),
    ...makeExtrudeMethods(session),
    ...makePolygonMethods(() => api),
    assembly(name) {
      return makeAssembly(name, session);
    },
    ...makeParamMethods(session),
    configurations(sets) {
      declareConfigurations(session, sets);
    },
    definePart(part) {
      return definePartShape(session, part);
    },
    ...makePartsLib(ctx),
    ...makeNurbsSurfaceMethods(session),
    ...makeCurveMethods(session),
    ...makeSweepMethods(session),
    ...makeModuleNamespaces(session),
    ...makeCaptureMethods(session),
    ...makeRequirementMethods(session),
    ...makeRibMethod(() => api),
    ...makeWeldmentMethods(session, () => api),

    // joint.* is bound below after the api object is fully constructed, so
    // the namespace closes over the FINAL `api` (including box/cylinder/etc.).
    joint: undefined as unknown as KernelCadApi['joint'],
  };
  // G1 — bind joint.* after the api object exists, so the namespace can
  // compose shapes through the same captured-session pipeline as user
  // scripts (box / cylinder / extrudeRoundedRect / union / subtract).
  api.joint = makeJointNamespace(api);
  return api;
}

// V slice — re-export the Curve3D analytics types so downstream consumers
// (skill snippets, eval harnesses, MCP tool wrappers) can pull them from
// the single public-API module rather than reaching into capture/.
export type {
  Curve3D,
  Curve3DAnalytics,
  CurveLengthSample,
  CurveCurveIntersection,
  CurveSurfaceIntersection,
} from './capture/curveProxy';
export type { IsoThreadInfo, ThreadedRodOptions } from './apiThreadMethods';
export type { RibOptions, RibPoint } from './apiRibMethod';
export type {
  AngleProfile,
  CChannelProfile,
  FlatBarProfile,
  GussetOptions,
  RectTubeProfile,
  RoundTubeProfile,
  SquareTubeProfile,
  StructuralMemberOptions,
  StructuralProfile,
  TrimPlaneSpec,
  WeldmentCutItem,
  WeldmentFrameOptions,
  WeldmentFrameResult,
  WeldmentMemberSpec,
  WeldmentTrimMode,
} from './apiWeldmentMethods';
export type {
  SpurGearPair,
  SpurGearPairOptions,
  SpurGearGeneratingCut,
  SpurGearToothInterferenceReport,
} from './spurGearPair';
