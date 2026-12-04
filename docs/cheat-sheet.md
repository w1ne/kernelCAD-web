<!-- GENERATED — do not edit by hand, run `npx tsx scripts/buildCheatSheet.ts` -->

# kernelCAD cheat sheet

The script API, grouped by the job you are doing rather than by the object you
call it on. Rows come from `src/agent/mcp/tools/listApi.ts`; for the full
description of any entry, call `lookup_api(query)`.

Offline fabrication cost is not a script call. Use the MCP tool `estimate_cost`
for a labelled USD heuristic (3d-print, cnc, sheet-cut). It is not a supplier quote.
A 1D fit check is `analyze_tolerance_stack`: worst case and RSS from explicit
contributors or from `shape.dimension` tolerances. It is not a GD&T study.
A scanned envelope is not a solid. `load_scan_reference` reads a PLY or XYZ
cloud, and `fit_model_to_scan` compares a parametric bounding box. Booleans
on the cloud are refused.
from a bounding box plus stock. Its G-code is not the FDM slicer export.
A bare nominal diameter becomes a coarse ISO thread with
`hole({ diameter, thread: true })` or the MCP tool `resolve_metric_thread`.
Clearance bores stay on `clearanceFitForHoleDiameter`.
A boolean that must keep the scrap is `shape.split(other)`.
Default keep `parts` returns a Scene of `intersection`, `a_only` and `b_only`.
The MCP tool is `split_keep_parts`.
Labeled views of one STEP import are `inspect_step_views`. Face edits on that
import use `faces[i].ref` (`{ near: centroid }` when the listing id is positional).
Those selectors do not survive a later edit.

| Task | What it covers |
|---|---|
| [Start a shape](#start-a-shape) | The first call in any model: a solid primitive, or a 2D profile to extrude. |
| [Add material](#add-material) | Turn a profile into a solid, grow one along a path, or pad it onto a face. |
| [Remove material](#remove-material) | Cut into a solid: bolt holes, pockets, slots, plain subtraction. |
| [Combine shapes](#combine-shapes) | Merge or intersect solids, or group them without paying for a boolean. |
| [Finish edges](#finish-edges) | Break edges, add draft, hollow out a wall or fill it with a lattice, fold sheet metal. |
| [Select geometry](#select-geometry) | Pick the edges or faces a feature acts on. Query first, then sort or group what comes back. |
| [Place & transform](#place--transform) | Move a body into position, mirror it, or repeat it. |
| [Assemble](#assemble) | Build a mechanism from parts: connectors, mates, joints, posed Scenes. |
| [Curves & surfaces](#curves--surfaces) | NURBS curves and surfaces, plus the evaluators for measuring them before they become solids. |
| [Measure & verify](#measure--verify) | Ask the kernel what you actually built, and check it before shipping. After dfm_review, dfm_fix_recheck applies one safe shell, fillet, or draft edit and runs that review again. |
| [Parametrize](#parametrize) | Declare editable dimensions and do arithmetic on them (JS operators throw on a ParamRef). |
| [Import & export](#import--export) | Bring in vendor geometry, and write models back out. Use native BREP for exact kernelCAD transfers and STEP for exact exchange with other CAD systems. [IGES import](features/iges-import.md) returns a validated faceted B-rep. |
| [Annotate & present](#annotate--present) | Present a model and declare drawing intent without changing its geometry: text, color, lighting, camera, motion, drawing GD&T, and review requirements. |

## Start a shape

The first call in any model: a solid primitive, or a 2D profile to extrude.

| Call | What it does |
|---|---|
| `box(x, y, z, centered?, opts?) => Shape` | Axis-aligned box. |
| `cylinder(h, r, segments?, opts?) => Shape` | Z-axis cylinder centred on the Z axis in X/Y; bottom on the XY plane (spans z = 0..h), radius r. |
| `sphere(r) => Shape` | Sphere centered at the origin, radius r. |
| `torus(majorR: number, minorR: number, segments?: number) => Shape` | Solid torus centered on world origin, axis along world +Z. |
| `spring({ length, coilRadius, wireRadius, turns, axis?, pointsPerTurn?, endStyle?, segments? }) => Shape` | Build a helical spring as a round wire swept along an exact helix, producing one continuous watertight solid. |
| `pipe(points: Vec3[], radius: number, opts?: { bendRadius?: number }) => Shape` | Solid circular pipe along a polyline: straight legs joined by constant-radius bends. |
| `threadedRod({ spec: string, length: number, chamfer?: boolean \| number, cosmetic?: boolean, clearance?: number }) => Shape` | A real ISO metric EXTERNAL thread (60° basic profile, right-hand) along +Z from z = 0 to `length`; the ridge centre crosses +X at every z = k·pitch, so a modelled `threadedHole` whose entry face is on a whole pitch mates in phase. |
| `isoThread(spec: string) => { spec, diameter, pitch, coarse, standard, pitchDiameter, minorDiameter, rootDiameter, tapDrill, threadDepth }` | Resolve an ISO metric thread designation. |
| `metricThreadFromDiameter(diameterMm: number, opts?: { kind?: 'nominal' \| 'tap_drill' \| 'auto', toleranceMm?: number }) => IsoThreadInfo` | Resolve the ISO 261 coarse metric thread for a diameter in millimetres. |
| `spurGear({ module, teeth, faceWidth, pressureAngle?, bore?, backlash? }) => Shape` | Build an involute spur gear as ONE manifold solid. |
| `spurGearPair({ module, teeth, drivenTeeth?, ratio?, drivenModule?, pressureAngle?, faceWidth, backlash?, phase?, centerDistance?, driverBore?, drivenBore?, name? }) => SpurGearPair` | External spur pair at centre distance (m1·z1 + m2·z2)/2, phased so a tooth space faces the driver. |
| `internalSpurGear({ module, teeth, faceWidth, pressureAngle?, backlash?, rimThickness?, profileShift? }) => Shape` | Build an involute INTERNAL / ring gear as ONE manifold solid: outer rim minus a bore whose flanks are the external spur profile mirrored through the pitch circle. |
| `ringGear({ module, teeth, faceWidth, pressureAngle?, backlash?, rimThickness?, profileShift? }) => Shape` | Alias of internalSpurGear — involute internal / ring gear. |
| `internalGear({ module, teeth, faceWidth, pressureAngle?, backlash?, rimThickness?, profileShift? }) => Shape` | Alias of internalSpurGear — involute internal gear. |
| `planetaryToothCompatibility({ sunTeeth, planetTeeth, ringTeeth }) => void` | Validate coaxial planetary tooth counts: throws feature.invalid-args unless ringTeeth === sunTeeth + 2·planetTeeth (same module and pressure angle assumed). |
| `extrudeRect(w, h, height, opts?) => Shape` | Extrude a w-by-h rectangle (XY, centred on the origin) by `height` along Z (spans z = 0..height). |
| `extrudeCircle(r, height, opts?) => Shape` | Extrude a radius-r circle (XY, centred on the origin) by `height` along Z (spans z = 0..height). |
| `extrudePolygon(points, depth, opts?) => Shape` | Extrude a 2D polygon (array of [x, y] points; coordinates and `depth` accept ParamRefs) by `depth` along Z. |
| `extrudeRoundedRect(width, height, radius, depth, opts?) => Shape` | Extrude a rounded rectangle (corner radius) by `depth`. |
| `filletPolygon(points: [number, number][], radius, opts?: { segments?: number }) => [number, number][]` | Round every corner of a closed 2D polygon with tangent arcs and return points for extrudePolygon / the prism helpers. |
| `prismSide(points: [number, number][], halfY?: number) => Shape` | Side-view mask prism: points are (station s, height z), extruded through Y from -halfY to +halfY (default 1200). |
| `prismSideY(points: [number, number][], y0: number, y1: number) => Shape` | Side-view mask prism on one side only: points are (s, z), extruded through Y from y0 to y1 (y1 > y0). |
| `prismFront(points: [number, number][], x0: number, x1: number) => Shape` | Front-view mask prism: points are (Y, Z), extruded along X from x0 to x1. |
| `prismPlan(points: [number, number][], z0: number, z1: number) => Shape` | Plan-view mask prism: points are (X, Y), extruded along Z from z0 to z1. |
| `sheetMetal(profile: Sketch, { thickness, kFactor, faceLabels? }) => Shape` | Build a sheet-metal body from a closed planar Sketch. |
| `sdf : { sphere(r), box(size), cylinder(r, h), torus(R, r), smoothBlend(a, b, k), materialize(field, opts?), bind(name, field) }` | SDF authoring namespace (W2.3 slice-1). |
| `structuralMember(from: Vec3, to: Vec3, opts: { profile: StructuralProfile, up?: Vec3, startTrimPlane?: { point: Vec3, normal: Vec3 }, endTrimPlane?: { point: Vec3, normal: Vec3 }, extendStart?: number, extendEnd?: number }) => Shape` | Extrude a standard structural profile between 3D points `from` and `to`. |
| `weldmentFrame(members: WeldmentMemberSpec[], opts?: { cornerTrim?: "miter" \| "butt" \| "none", fuse?: boolean }) => { members: Shape[], cutList: WeldmentCutItem[], combined: Shape }` | Build a structural weldment frame from an array of `{ from, to, profile, up?, trim?, label? |
| `gusset(corner: Vec3, dirA: Vec3, dirB: Vec3, opts: { legA: number, legB: number, thickness: number, cornerRelief?: number, tipChamfer?: number, offset?: number }) => Shape` | Build a triangular structural corner gusset plate anchored at 3D `corner`, spanning `legA` along `dirA` and `legB` along `dirB`, extruded by `thickness` centered on the `(dirA, dirB)` plane (shifted by optional `offset` along `normalize(dirA × dirB)`). |
| `path() => PathBuilder` | Start a 2D path: chain moveTo / lineTo / arcs / .close() to get a Sketch. |
| `PathBuilder.moveTo(x: Editable<number>, y: Editable<number>) => PathBuilder` | Start the path at (x, y). |
| `PathBuilder.lineTo(x: Editable<number>, y: Editable<number>) => PathBuilder` | Add a straight line segment to (x, y). |
| `PathBuilder.close() => Sketch` | Close the path; returns a Sketch that can be extruded/revolved/swept. |
| `PathBuilder.label(name: string) => PathBuilder` | Tag the previous segment so it can be referenced later in fillet/chamfer/shell as `{face: name}`. |
| `PathBuilder.circle(cx: Editable<number>, cy: Editable<number>, r: Editable<number>, segments?: number) => Sketch` | Closed circle profile centered at (cx, cy) with radius r. |
| `PathBuilder.slot(cx: Editable<number>, cy: Editable<number>, opts: { width: Editable<number>, centerDistance?: Editable<number>, length?: Editable<number>, angleDeg?: number }) => Sketch` | Closed slot (stadium: two parallel flats and two semicircular ends) centred at (cx, cy), long axis along sketch +X; angleDeg turns it counterclockwise. |
| `PathBuilder.ellipse(cx: Editable<number>, cy: Editable<number>, rx: Editable<number>, ry: Editable<number>, opts?: { rotationDeg?: number }) => Sketch` | Closed ellipse profile centered at (cx, cy) with semi-axes rx (along sketch +X) and ry; opts.rotationDeg turns the rx axis counterclockwise. |
| `PathBuilder.ellipseArc(x: number, y: number, rx: number, ry: number, opts?: { rotationDeg?: number; largeArc?: boolean; clockwise?: boolean }) => PathBuilder` | Exact elliptical arc from the current pen to (x, y) on an ellipse with semi-axes rx, ry (SVG `A`, Y axis up). |
| `PathBuilder.tangentArc(x: Editable<number>, y: Editable<number>) => PathBuilder` | Arc continuing tangent from the previous segment to (x, y). |
| `PathBuilder.threePointsArc(x: Editable<number>, y: Editable<number>, midX: Editable<number>, midY: Editable<number>) => PathBuilder` | Arc through start, midpoint, and end. |
| `PathBuilder.sagittaArc(x: Editable<number>, y: Editable<number>, sagitta: Editable<number>) => PathBuilder` | Arc by chord + perpendicular bulge height. |
| `PathBuilder.bulgeArc(x: Editable<number>, y: Editable<number>, bulge: Editable<number>) => PathBuilder` | Arc by chord + DXF bulge factor (tan(angle/4)). |
| `PathBuilder.radiusArc(x: Editable<number>, y: Editable<number>, radius: Editable<number>) => PathBuilder` | Arc by chord + explicit radius. |
| `PathBuilder.tangentCircle(entities: TangentEntity2D[], opts?: { radius?: Editable<number>; near?: [Editable<number>, Editable<number>] }) => Sketch` | Closed circle tangent to other 2D geometry. |
| `PathBuilder.tangentLine(a: TangentEntity2D, b: TangentEntity2D, opts?: { near?: [Editable<number>, Editable<number>] }) => PathBuilder` | Straight segment along the line TANGENT to two circles — the belt/pulley move. |
| `PathBuilder.smoothSpline(x: Editable<number>, y: Editable<number>, opts?: { startTangent?: [Editable<number>, Editable<number>]; endTangent?: [Editable<number>, Editable<number>] }) => PathBuilder` | C1-smooth spline segment (one cubic Bezier) from current position to (x, y); inherits start tangent from prior segment. |
| `PathBuilder.spline(points: Array<[Editable<number>, Editable<number>]>, opts?: { tension?: Editable<number> }) => PathBuilder` | NURBS Slice D — N-waypoint B-spline interpolation. |
| `PathBuilder.nurbsSegment(controlPoints: Array<[Editable<number>, Editable<number>]>, opts?: { degree?: number; weights?: number[]; knots?: number[] }) => PathBuilder` | NURBS Slice D — explicit B-spline segment defined by a control polygon. |
| `PathBuilder.bezierTo(c1: [Editable<number>, Editable<number>], c2: [Editable<number>, Editable<number>], end: [Editable<number>, Editable<number>]) => PathBuilder` | Cubic Bézier from the current pen via control points c1, c2 to end (SVG `C`). |
| `PathBuilder.quadraticTo(c: [Editable<number>, Editable<number>], end: [Editable<number>, Editable<number>]) => PathBuilder` | Quadratic Bézier from the current pen via control point c to end (SVG `Q`). |
| `hermiteG2(a: { point: Vec3; tangent: Vec3; curvature?: Vec3 }, b: { point: Vec3; tangent: Vec3; curvature?: Vec3 }) => Curve3D` | Quintic Hermite Curve3D that interpolates the two endpoints with matching positions, first derivatives (tangents), and second derivatives (curvatures). |
| `PathBuilder.hermiteG2(a: HermiteEndpoint2D, b: HermiteEndpoint2D) => PathBuilder` | NURBS Slice D — 2D quintic-Hermite transition between two endpoints, each with prescribed point + first derivative (tangent) + optional second derivative (curvature). |
| `Shape.sectionSketch(plane: 'xy' \| 'xz' \| 'yz' \| { plane, offset? } \| { origin, normal }, opts?: { curveTolerance? }) => Promise<Sketch>` | AWAIT THIS — returns Promise<Sketch>; chaining a Sketch method (e.g. |
| `Shape.faceSketch(face: FaceSelector \| string, opts?: { curveTolerance? }) => Promise<Sketch>` | AWAIT THIS — returns Promise<Sketch>; chaining a Sketch method (e.g. |
| `Shape.silhouette(direction?: [number, number, number], opts?: { curveTolerance? }) => Promise<Sketch>` | AWAIT THIS — returns Promise<Sketch>; chaining a Sketch method (e.g. |
| `Sketch.offset(distance: number, opts?: { corners?: 'round' \| 'sharp' }) => Promise<Sketch>` | Parallel curve of this closed profile, `distance` mm away, as a new Sketch. |
| `Surface.offset(distance: Editable<number>) => Surface` | Offset this surface by a signed `distance` mm along its normal and return a new Surface. |

## Add material

Turn a profile into a solid, grow one along a path, or pad it onto a face.

| Call | What it does |
|---|---|
| `Sketch.extrude(depth: Editable<number>, opts?: { faceLabels?, twistAngle?, taperDeg?, symmetric? }) => Shape` | Extrude this closed sketch normal to its plane by `depth` (mm). |
| `Sketch.revolve(opts?: { angleDeg?: Editable<number>, faceLabels?, symmetric?, axis?: { through: [Editable<number>, Editable<number>], direction: [Editable<number>, Editable<number>] } }) => Shape` | Revolve around the Z axis by default, or around an explicit in-plane axis from `opts.axis`, 360 degrees unless `angleDeg` (number or ParamRef). |
| `Sketch.revolve() => Shape` | Revolve 360 degrees around the Z axis. |
| `Sketch.sweep(rail, opts?: { frenet?, transitionMode?, spine?, section?: 'axial' \| 'transverse', bendRadius? }) => Shape` | Sweep one connected profile along a 3D rail, preserving enclosed openings on polyline and smooth spines. |
| `Sketch.sweep(rail, opts?: { frenet?, transitionMode?, spine?, bendRadius? }) => Shape` | Sweep one connected profile along a 3D rail, preserving enclosed openings on polyline and smooth spines. |
| `Sketch.loft(other: Sketch \| Sketch[], opts?: { spacing?, planes?, twistDeg?, twistCenter?, ruled?, startPoint?, endPoint?, faceLabels?, continuity?: "G0" \| "G1" \| "G2", spanSize?: number, mode?: "single" \| "sewn" }) => Shape` | Loft this profile through one or more additional sections to produce a 3D solid that smoothly interpolates between them. |
| `Sketch.loft(other: Sketch \| Sketch[], opts?: { spacing?, planes?, twistDeg?, twistCenter?, ruled?, startPoint?, endPoint?, faceLabels?, rails?: Curve3D[], continuity?: "G0" \| "G1" \| "G2", spanSize?: number, mode?: "single" \| "sewn" }) => Shape` | Loft this profile through one or more additional sections to produce a 3D solid that smoothly interpolates between them. |
| `variableSweep(spine: Curve3D \| Sketch \| Vec3[], sections: Array<{ t: number; profile: Sketch }>, opts?: { closed?: boolean; continuity?: "C0" \| "C1" \| "C2" }) => Shape` | Multi-section sweep that blends `sections[i].profile` along the spine at the section's `t ∈ [0, 1]` spine parameter. |
| `helix({ radius: Editable<number>, pitch: Editable<number>, turns: Editable<number>, axis?, pointsPerTurn?, startAngle?: Editable<number> }) => [number, number, number][]` | Helix rail for `Sketch.sweep`. |
| `rib(base: Shape, centerline: [number, number][], opts: { thickness: number, height: number, startZ?: number }) => Shape` | Create a vertical, constant-thickness rib from an open XY centerline and fuse it to the base. |
| `Shape.pad(profile: PathBuilder \| Sketch, opts: { face: FaceSelector \| string, depth?: number, upToFace?: FaceRef }) => Shape` | Sketch-driven ADDITIVE extrude — the counterpart of `cutout`. |

## Remove material

Cut into a solid: bolt holes, pockets, slots, plain subtraction.

| Call | What it does |
|---|---|
| `Shape.subtract(...others) => Shape` | Boolean difference (this minus others). |
| `Sketch.subtract(other: Sketch \| Sketch[]) => Promise<Sketch>` | 2D subtraction: this closed profile minus one or more other profiles, as a new Sketch. |
| `ParamRef.subtract(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value equals this ParamRef minus `other`. |
| `Shape.hole(face: FaceSelector \| string, opts: { u, v, diameter, depth?: number \| "through", at?: Vec3 \| { angleDeg, z }, axis?: Vec3, upToFace?: FaceRef, counterbore?: { diameter, depth }, countersink?: { diameter, angleDeg? }, drillPoint?: boolean \| { angleDeg? }, thread?: true \| { pitch?, fromDiameter?: boolean, modeled?: boolean, clearance? } }) => Shape` | Drill a single hole. |
| `Shape.holes(face: FaceSelector \| string, opts: { positions: Array<{u,v}>, diameter, depth?, upToFace?, counterbore?, countersink?, drillPoint?: boolean \| { angleDeg? }, thread?: true \| { pitch?, fromDiameter?: boolean, modeled?, clearance? } }) => Shape` | Drill N holes in one feature record. |
| `Shape.threadedHole(face: FaceSelector \| string, opts: { u, v, spec?: string, diameter?: number, depth: number \| 'through', modeled?: boolean, clearance?, name? }) => Shape` | ISO metric tapped hole by designation (`spec: 'M6'` coarse, or `'M6x0.75'`) or by nominal diameter (`diameter: 12` → M12×1.75). |
| `Shape.cutout(profile: PathBuilder \| Sketch, opts: { face: FaceSelector \| string, depth?: number \| "through", upToFace?: FaceRef, depthMode?: "blind" \| "symmetric" }) => Shape` | Sketch-driven subtractive extrude for irregular shapes hole() can't express (slots, D-shapes, keyhole pockets). |

## Combine shapes

Merge or intersect solids, or group them without paying for a boolean.

| Call | What it does |
|---|---|
| `union(...shapes) => Shape` | Boolean union of two or more shapes. |
| `Shape.union(...others) => Shape` | Boolean union with one or more shapes. |
| `Sketch.union(other: Sketch \| Sketch[]) => Promise<Sketch>` | 2D union of this closed profile with one or more other profiles, as a new Sketch. |
| `Shape.intersect(...others) => Shape` | Boolean intersection. |
| `Sketch.intersect(other: Sketch \| Sketch[]) => Promise<Sketch>` | 2D intersection: the region this closed profile shares with every other profile, as a new Sketch. |
| `Curve3D.analytics.intersect(other: Curve3D \| Surface, opts?: { tolerance?: number }) => CurveCurveIntersection[] \| CurveSurfaceIntersection[]` | Geometric intersection of this curve with another `Curve3D` (returns `{ tA, tB, ptA, ptB, distance }` records) or with a `Surface` from `nurbsSurface()` (returns `{ tCurve, uv, pt }` records). |
| `Shape.split(other: Shape, opts?: { keep?: 'parts' \| 'intersection' \| 'a_only' \| 'b_only' }) => Scene \| Shape` | Keep the overlap and both leftovers as named parts. |
| `Surface.split(by: Surface \| Shape) => [Surface, Surface]` | Split this surface at its intersection with `by` and return both resulting Surface halves as `[first, second]`, ordered by descending face area. |
| `Shape.splitByPlane(normal: Vec3, offset: Editable<number>) => [Shape, Shape]` | Split this solid at the infinite plane dot(point, normal) = offset. |
| `Scene.toCompound() => Shape` | Groups bodies without booleaning. |
| `Scene.toUnion() => Shape` | Explicit boolean fuse of all parts into one Shape. |

## Finish edges

Break edges, add draft, hollow out a wall or fill it with a lattice, fold sheet metal.

| Call | What it does |
|---|---|
| `Shape.fillet(radius, edges?: EdgeSelector, opts?: { continuity?: 'G1' \| 'G2'; endRadius?: Editable<number> }) => Shape` | Round edges. |
| `Shape.filletIntersection(cutter: Shape, radius: Editable<number>, opts?: { sides?: 'body' \| 'both'; toleranceMm?: Editable<number>; continuity?: 'G1' \| 'G2' }) => Shape` | Round the seam where `cutter` met this body; unknown option keys throw `feature.invalid-args`. |
| `Shape.chamfer(distance, edges?: EdgeSelector, opts?: { distance2?: Editable<number>; angleDeg?: Editable<number>; face?: FaceSelector \| string }) => Shape` | Bevel edges. |
| `Shape.draft(angleDeg: Editable<number>, opts: { face: FaceSelector \| string \| (FaceSelector \| string)[]; neutralPlane?: string; pullDir?: [number, number, number] }) => Shape` | Taper the selected face(s) for moldability. |
| `Shape.shell(thickness, opts: { face?: FaceSelector \| FaceSelector[]; closed?: true; direction?: 'inward' \| 'outward' }) => Shape` | Hollow the solid to a wall of `thickness`. |
| `Shape.lattice(opts: { type?: 'gyroid' \| 'schwarzP' \| 'diamond' \| 'neovius'; variant?: 'sheet' \| 'network'; cell: Editable<number>; wall?: Editable<number>; density?: Editable<number>; skin?: Editable<number>; grade?: { from: 'surface' \| 'holes' \| 'fea'; near?: number; far?: number; over?: number; study?: string; bands?: { name, fromYield, densityPercent }[] }; frame?: 'part' \| 'world' \| 'cylindrical'; axis?: { origin, direction }; resolution?: number; tolerance?: number }) => Shape` | Fill the body with a triply periodic minimal surface lattice inside a solid skin. |
| `Shape.offsetFaces(faces: FaceSelector \| FaceSelector[], distance: Editable<number>) => Shape` | Push or pull planar and full cylindrical faces along their outward normals. |
| `Shape.moveFaces(faces: FaceSelector \| FaceSelector[], by: [number, number, number]) => Shape` | Move planar faces by `by` (mm). |
| `Shape.bend(edgeRef: EdgeSelector \| string, angle: Editable<number>, radius: Editable<number>) => Shape` | Add a sheet-metal bend along a linear edge. |
| `Shape.bead(opts: { from: [Editable<number>, Editable<number>]; to: [Editable<number>, Editable<number>]; width: Editable<number>; height: Editable<number>; profile?: 'round' \| 'u' \| 'v'; side?: 'top' \| 'bottom' }) => Shape` | Form a closed embossed stiffening bead along [from -> to] in flat-blank XY coordinates on a sheetMetal(...) body. |
| `Shape.flattenPattern() => Region` | Return the unfolded 2D flat-pattern of this bent sheet-metal Shape as a Region (closed outer wire + holes + bend-line metadata + source plane). |

## Select geometry

Pick the edges or faces a feature acts on. Query first, then sort or group what comes back.

| Call | What it does |
|---|---|
| `selectEdges(shape, query?) => Promise<ShapeList<EdgeSegment>>` | Pre-select edges by EdgeQuery. |
| `selectEdge(shape, query) => Promise<EdgeSegment>` | Like selectEdges but throws if zero or multiple edges match. |
| `select : <T>(items: Iterable<T>) => ShapeList<T>` | Wrap any array of topology query results in a `ShapeList` so the selector algebra applies — face summaries from `inspect({ of: 'faces' })`, `ResolvedEntity[]` from `q.face(...).evaluate(scene)`, or a hand-assembled list. |
| `q : { face, edge, vertex, connector, part, solid, createdBy, newSince, derivedFrom, ownedByPart, ownerPart, union, intersection, subtraction, containsPoint, closestTo, geometryType, withLabel, withFeatureName, nthElement, fromString, nothing, everything }` | Query DSL constructor namespace. |
| `faces(shape, query?) => RequirementSelectionHandle` | Select all faces of `shape` matching a FaceQuery (default every face) for a requirement predicate. |
| `edges(shape, query?) => RequirementSelectionHandle` | Select all edges of `shape` matching an EdgeQuery (default every edge) for a requirement predicate. |
| `ShapeList.sortBy(criterion: 'X' \| 'Y' \| 'Z' \| Vec3 \| 'area' \| 'length' \| 'radius', opts?: { descending?: boolean; tolerance?: number }) => ShapeList<T>` | Order the list by a criterion, ascending by default. |
| `ShapeList.sortByDistance(point: Vec3, opts?: { descending?: boolean; tolerance?: number }) => ShapeList<T>` | Order by straight-line distance from each entity position to `point`, nearest first. |
| `ShapeList.groupBy(criterion: 'X' \| 'Y' \| 'Z' \| Vec3 \| 'area' \| 'length' \| 'radius', opts?: { tolerance?: number; descending?: boolean }) => ShapeGroups<T>` | Partition into groups sharing a quantized criterion value — one group per Z level, per hole diameter, per face area. |
| `ShapeList.filterBy(spec: ((item: T) => boolean) \| Axis \| string, opts?: { angleTolerance?: number }) => ShapeList<T>` | Keep matching entities. |
| `ShapeList.filterByPosition(axis: 'X' \| 'Y' \| 'Z' \| Vec3, min: number, max: number, opts?: { inclusive?: boolean }) => ShapeList<T>` | Keep entities whose position projected onto `axis` falls within [min, max] (mm). |
| `ShapeList.take(n: number) => ShapeList<T>` | First `n` entities, clamped to the list length. |
| `ShapeList.first : T \| undefined` | Getter — the first entity, or `undefined` when the list is empty. |
| `ShapeList.last : T \| undefined` | Getter — the last entity, or `undefined` when the list is empty. |
| `ShapeList.at(i: number) => T \| undefined` | Entity at index `i`; negative indexes count from the end. |

## Place & transform

Move a body into position, mirror it, or repeat it.

| Call | What it does |
|---|---|
| `Shape.translate(x: Editable<number>, y: Editable<number>, z: Editable<number>) => Shape; (vector: [x, y, z]) => Shape` | Translate by (x, y, z), or by one [x, y, z] array. |
| `Sketch.translate(dx: Editable<number>, dy: Editable<number>) => Sketch` | Move this sketch by (dx, dy) mm in its own plane, returning a new Sketch. |
| `Shape.rotate(axis: [Editable<number>, Editable<number>, Editable<number>], degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]) => Shape` | Rotate `degrees` around `axis` (vector); pivot defaults to origin. |
| `Sketch.rotate(angleDeg: number, center?: [Editable<number>, Editable<number>]) => Sketch` | Turn this sketch counter-clockwise by angleDeg in its own plane about `center` (default the sketch origin [0, 0]), returning a new Sketch. |
| `Shape.rotateX(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]) => Shape` | Rotate `degrees` around the world X axis. |
| `Shape.rotateY(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]) => Shape` | Rotate `degrees` around the world Y axis. |
| `Shape.rotateZ(degrees: Editable<number>, pivot?: [Editable<number>, Editable<number>, Editable<number>]) => Shape` | Rotate `degrees` around the world Z axis. |
| `Shape.transform(t: Transform) => Shape` | Apply an SE(3) Transform. |
| `Shape.alongAxis(axis: [number, number, number]) => Shape` | Orient this shape so its current +Z axis aligns with the given direction. |
| `Shape.scale(factor: Editable<number> \| [Editable<number>, Editable<number>, Editable<number>]) => Shape; (sx: Editable<number>, sy: Editable<number>, sz: Editable<number>) => Shape` | Scale this shape uniformly or per-axis. |
| `Sketch.scale(factor: Editable<number>, center?: [Editable<number>, Editable<number>]) => Sketch` | Resize this sketch uniformly by `factor` about `center` (default the sketch origin [0, 0]), returning a new Sketch. |
| `Shape.reflect(plane: 'xy' \| 'xz' \| 'yz' \| { plane: 'xy' \| 'xz' \| 'yz'; offset: number }) => Shape` | Reflect (pure rigid-body transformation) across a cardinal plane or an offset parallel plane. |
| `Sketch.reflect(axis: 'x' \| 'y' \| { axis: 'x' \| 'y'; offset: Editable<number> }) => Sketch` | Reflect this sketch's path across an axis, returning a new Sketch. |
| `Sketch.reflect(axis: 'x' \| 'y' \| { axis: 'x' \| 'y'; offset: number }) => Sketch` | Reflect this sketch's path across an axis, returning a new Sketch. |
| `Shape.mirror(plane: 'xy' \| 'xz' \| 'yz' \| { plane: 'xy' \| 'xz' \| 'yz'; offset: number } \| { origin: Vec3; normal: Vec3 }) => Shape` | Boolean union of the source and its reflection across a cardinal plane, an offset cardinal plane, or a plane through origin with the given non-zero normal. |
| `Shape.patternLinear({ count, direction, spacing }) => Shape` | Repeat this shape in a linear array. |
| `Shape.patternGrid({ x: { count, direction, spacing }, y: { count, direction, spacing } }) => Shape` | Repeat this shape in a two-axis grid. |
| `Shape.patternCircular({ count, axis: [x, y, z] \| 'X' \| 'Y' \| 'Z' \| '-X' \| '-Y' \| '-Z', angleDeg?, pivot? }) => Shape` | Repeat this shape around an axis line (a bolt circle on an XY plate is `axis: 'Z'`). |
| `Shape.recenter(opts?: { x?: boolean; y?: boolean; z?: boolean }) => Promise<Shape>` | Translate this Shape so its bounding-box center lands on the world origin, then return it for chaining. |
| `Shape.seatOnFloor(opts?: { center?: boolean }) => Promise<Shape>` | Translate this Shape so it rests on the z = 0 floor (bbox min.z → 0), centered in x/y over the origin; returns it for chaining. |

## Assemble

Build a mechanism from parts: connectors, mates, joints, posed Scenes.

| Call | What it does |
|---|---|
| `assembly(name?) => Assembly` | Declare a glued or bonded planar interface with `arm.mate(name, a, b, 'fastened', { adhesive: { faceA: 'right', faceB: 'left' } })`. |
| `joint : { clevis(opts: ClevisJointOptions): ClevisJoint }` | Mechanism-delivery joint helpers. |
| `Scene.part(name: string) => ScenePart` | Look up a part by its assembly-unique name. |
| `Scene.parts : readonly ScenePart[]` | Frozen, ordered list of parts in the Scene; ordering matches the order parts were added to the Assembly. |
| `Scene.assemblyName : string` | Name passed to `assembly(name?)` at capture time; "unnamed-assembly" if no name was provided. |
| `Shape.resolutionInputs() => { records: FeatureRecord[]; paramTable: ParamTable }` | Live feature records and param table for this shape. |

## Curves & surfaces

NURBS curves and surfaces, plus the evaluators for measuring them before they become solids.

| Call | What it does |
|---|---|
| `nurbsCurve(controlPoints: Vec3[], opts?: { degree?: number; weights?: number[]; knots?: number[]; closed?: boolean }) => Curve3D` | 3D NURBS curve from a control net. |
| `bezier(points: Vec3[]) => Curve3D` | 3D Bézier curve on its control polygon: 3 points = quadratic, 4 = cubic (2–26 points). |
| `spline3d(points: Vec3[], opts?: { tension?: number; closed?: boolean }) => Curve3D` | Catmull-Rom-to-cubic-Bezier convenience that interpolates the supplied points through a cubic NURBS curve. |
| `hermiteG2(a: { point: Vec3; tangent: Vec3; curvature?: Vec3 }, b: { point: Vec3; tangent: Vec3; curvature?: Vec3 }) => Curve3D` | Quintic Hermite Curve3D that interpolates the two endpoints with matching positions, first derivatives (tangents), and second derivatives (curvatures). |
| `PathBuilder.hermiteG2(a: HermiteEndpoint2D, b: HermiteEndpoint2D) => PathBuilder` | NURBS Slice D — 2D quintic-Hermite transition between two endpoints, each with prescribed point + first derivative (tangent) + optional second derivative (curvature). |
| `curveBridge(a: Curve3D, b: Curve3D, opts: { continuity: 'G1' \| 'G2'; ends?: 'end-start' \| 'end-end' \| 'start-start' \| 'start-end'; tension?: number }) => Curve3D` | Infer end points, tangents and (G2) curvature from two existing Curve3Ds and build a degree-5 Hermite blend. |
| `surfaceIntersection(a: Shape \| Surface, b: Shape \| Surface) => Promise<Curve3D[]>` | Exact surface–surface or face–face intersection. |
| `nurbsSurface({ controls, degree, weights?, knots?, periodic? }) => Surface` | Build a NURBS surface from an explicit control net + degree. |
| `surfaceFromCurves(sections: Sketch[]) => Surface` | Skin a NURBS surface through 2+ closed Sketch cross-sections in declaration order. |
| `surfaceFromBoundary(curves: Curve3D[], opts?: { continuity?: "C0" \| "C1" \| "C2" \| ("C0" \| "C1" \| "C2")[]; sampling?: number }) => Surface` | Build the shipped filling surface: one NURBS face through a closed loop of 3 or more boundary curves, with `Add_1` per boundary. |
| `sew(surfaces: Surface[], opts?: { tolerance?: number; requireClosed?: boolean }) => Shape` | Stitch N surfaces into a shell or closed solid. |
| `Shape.thicken(t: Editable<number>) => Shape` | Solidify an open shell returned by `sew([...])` or `surface.toShape()`. |
| `Surface.thicken(t: Editable<number>) => Shape` | Offset both sides of this surface by `t` mm and return the closed solid Shape. |
| `Surface.toShape() => Shape` | Wrap this surface as a single-face zero-volume Shape. |
| `Surface.trimTo(by: Surface \| Shape) => Surface` | Trim this surface at its intersection with `by` and return a new Surface representing the kept half. |
| `Shape.split(other: Shape, opts?: { keep?: 'parts' \| 'intersection' \| 'a_only' \| 'b_only' }) => Scene \| Shape` | Keep the overlap and both leftovers as named parts. |
| `Surface.split(by: Surface \| Shape) => [Surface, Surface]` | Split this surface at its intersection with `by` and return both resulting Surface halves as `[first, second]`, ordered by descending face area. |
| `Shape.projectCurve(closed: { source: ProjectCurveSource; face: FaceSelector \| string; scaleMode?: 'original' \| 'native' \| 'bounds' }) => Sketch; (open: { source: { kind: 'sketchCommands'; commands: SketchCommand[] }; face: FaceSelector \| string; asEdge: true; sourcePlane: { origin: Vec3; normal: Vec3; xAxis: Vec3 }; direction: Vec3 }) => Promise<Curve3D[]>` | Closed mode wraps a closed 2D path onto a face along its normal and returns a face-bound `Sketch`; chain `.extrude(d)` for raised silhouettes or use the parent `.subtract(...)` for engraved logos. |
| `Curve3D.sample(n: number) => [number, number, number][]` | Sample `n + 1` evenly-spaced points along the curve in the public `[0, 1]` parameter domain. |
| `Curve3D.pointAt(t: number) => [number, number, number]` | World-space point on the curve at parameter `t ∈ [0, 1]` (clamped). |
| `Curve3D.tangentAt(t: number) => [number, number, number]` | Unit tangent vector at parameter `t ∈ [0, 1]` (clamped). |
| `Curve3D.domain() => [number, number]` | Parametric domain. |
| `Curve3D.bridge(other: Curve3D, opts: { continuity: 'G1' \| 'G2'; ends?: 'end-start' \| 'end-end' \| 'start-start' \| 'start-end'; tension?: number }) => Curve3D` | Quintic Hermite blend from this curve to `other`. |
| `Curve3D.analytics.closestPoint(pt: Vec3, opts?: { tolerance?: number }) => Vec3` | World-space closest point on the curve to the query `pt` (Newton-Raphson). |
| `Curve3D.analytics.closestParam(pt: Vec3, opts?: { tolerance?: number }) => number` | Parametric coordinate `t ∈ [0, 1]` of the closest point on the curve to `pt`. |
| `Curve3D.analytics.divideByEqualArcLength(n: number) => CurveLengthSample[]` | Divide the curve into `n` equal-arc-length segments; returns `n + 1` `{ t, pt, arcLength }` samples covering both endpoints. |
| `Curve3D.analytics.divideByArcLength(arcLength: number) => CurveLengthSample[]` | Sample the curve every `arcLength` mm starting from `t = 0`. |
| `Curve3D.analytics.derivatives(t: number, numDerivs?: number) => Vec3[]` | Evaluate the curve and its first `numDerivs` derivatives at `t ∈ [0, 1]`. |
| `Curve3D.analytics.tessellate(opts?: { tolerance?: number }) => Vec3[]` | Adaptive polyline approximation of the curve at the given tolerance (mm). |
| `Shape.intersect(...others) => Shape` | Boolean intersection. |
| `Sketch.intersect(other: Sketch \| Sketch[]) => Promise<Sketch>` | 2D intersection: the region this closed profile shares with every other profile, as a new Sketch. |
| `Curve3D.analytics.intersect(other: Curve3D \| Surface, opts?: { tolerance?: number }) => CurveCurveIntersection[] \| CurveSurfaceIntersection[]` | Geometric intersection of this curve with another `Curve3D` (returns `{ tA, tB, ptA, ptB, distance }` records) or with a `Surface` from `nurbsSurface()` (returns `{ tCurve, uv, pt }` records). |

## Measure & verify

Ask the kernel what you actually built, and check it before shipping. After dfm_review, dfm_fix_recheck applies one safe shell, fillet, or draft edit and runs that review again.

| Call | What it does |
|---|---|
| `Shape.boundingBox(opts?: { exact?: boolean }) => Promise<{ min: [number, number, number]; max: [number, number, number]; size: [number, number, number]; center: [number, number, number] }>` | Axis-aligned bounding box in the CURRENT world frame (after every transform appended so far), in mm. |
| `bbox(selection) => RequirementPredicate` | Bounding-box size of a body selection in mm. |
| `Scene.bbox : { min: [number, number, number]; max: [number, number, number] }` | Lazy axis-aligned bounding box over all transformed parts. |
| `Curve3D.length() => number` | Total arc length in mm. |
| `Shape.lower() => Promise<OcctBackend>` | Eagerly lower this Shape for inspection. |
| `kinematic : KinematicFacade` | Namespace with in-process feasibility checks an agent can run before declaring a mechanism design done: `kinematic.checkMountingHoleConsistency(arm)` (fastener-side hole agreement; dispatches to the v0.7.4 substrate), `kinematic.checkSweptCollision(arm, opts?)` (sampled-pose collision sweep across declared joint ranges), `kinematic.suggestJointRanges(arm, opts?)` (suggested revolute and prismatic limits from exact clearance; the reported stop is the clear side of the bisection bracket so the limit keeps the requested clearance; other mates stay at their authored poses; `no-stop` means the sampled poses found no crossing, not a continuous proof the interval is clear; returns a limits snippet and does not edit the model), `kinematic.checkReachable(arm, opts)` (IK reachability — analytical Pieper first, DLS numeric fallback), `kinematic.checkLoadCapacity(arm, opts?)` (closed-form Euler-Bernoulli beam load check), `kinematic.checkStaticHold(arm, opts?)` (gravitational holding torque/force at a sampled pose grid vs actuator capacities declared on `arm.revolute` / `arm.prismatic`; no actuator coverage returns `ok: false` with `assembly.joint.static-hold.no-actuator`, unavailable assembly mass properties return `ok: false` with `assembly.joint.static-hold.mass-unavailable`, and mate-only mechanicalJoint chains are not evaluated), `kinematic.motionLoad(arm, opts?)` (per-joint wrench along the animation tracks, a joint-limit range, or explicit `poses`; also returns `partLoads`, the worst wrench per part in that part's frame, for `feaStudy({ loadsFrom })`), `kinematic.sweepTolerance({ code\|file, params, gates?, boundaryTolerance?, boundaryBudget? |
| `dfmSpec(spec: { minWall?: number; minClearance?: number; includeArticulatedMates?: boolean; ignore?: [string, string][]; exclude?: string[]; channels?: Array<{ part: string; name: string; openings: number; sealed?: boolean }>; process?: 'fdm' \| 'moulding'; buildDirection?: '+x' \| '-x' \| '+y' \| '-y' \| '+z' \| '-z' \| [number, number, number]; nozzleMm?: number; maxOverhangDeg?: number; maxBridgeMm?: number; printer?: string; pullDirection?: '+x' \| '-x' \| '+y' \| '-y' \| '+z' \| '-z' \| [number, number, number]; minDraftDeg?: number; minWallMm?: number; maxWallMm?: number; minRadiusMm?: number }) => DfmSpecHandle` | Declare printability (design-for-manufacture) gates for the model. |
| `Shape.feaStudy(spec: { material: 'mild-steel' \| 'aluminum-6061' \| 'stainless-304' \| 'stainless-316' \| 'copper' \| 'brass' \| 'fr4' \| 'tpu-95a' \| 'silicone' \| 'polycarbonate' \| 'delrin' \| 'acrylic' \| 'pla' \| 'petg' \| 'abs' \| 'asa' \| 'nylon' \| { E: number; nu: number; yield: number }; fixed: FaceQuery \| string; loads?: Array<{ faces: FaceQuery \| string; force: [number, number, number]; pointMm?: [number, number, number]; momentNmm?: [number, number, number]; coupling?: 'distributed' \| 'rigid'; name?: string }>; loadsFrom?: { motion: { partLoads: MotionPartLoadSample[] }; part: string; joint?: string; pose?: Record<string, number>; faces?: FaceQuery \| string; coupling?: 'distributed' \| 'rigid' }; meshSize?: number; minSafetyFactor?: number; name?: string }) => FeaStudyHandle` | Declare a linear-static structural study with material, fixed faces and total face forces in newtons; remote loads preserve force and moment about `pointMm`, and the native mesher rejects empty, nonfinite or nonpositive quadratic-mesh Jacobian checks. |
| `Shape.cfdStudy(spec: { flow: 'internal' \| 'external'; fluid?: 'water' \| 'air' \| { rho: number; nu: number }; fluidVolume?: 'interior' \| 'solid'; inlet?: FaceQuery \| string; outlet?: FaceQuery \| string \| Array<FaceQuery \| string>; velocity?: number; flowRateLpm?: number; outletPressurePa?: number; direction?: '+X' \| '-X' \| '+Y' \| '-Y' \| '+Z' \| '-Z'; meshSize?: number \| 'coarse' \| 'medium' \| 'fine'; iterations?: number; residualTarget?: number; turbulence?: 'auto' \| 'laminar' \| 'kOmegaSST'; referenceAreaMm2?: number; name?: string }) => CfdStudyHandle` | Declare a steady incompressible CFD study on this shape, run by the `run_cfd` MCP tool / `kernelcad cfd run` with OpenFOAM (snappyHexMesh + simpleFoam). |
| `Shape.flightStudy(spec: { motor: { thrustCurve?: [number, number][]; engFile?: string; totalMassKg?: number; propellantKg?: number; part?: string; cgFromNoseMm?: number }; aero?: { cd?: 'auto' \| number; refDiameterMm?: number; axis?: '+X' \| '-X' \| '+Y' \| '-Y' \| '+Z' \| '-Z'; nose?: { shape?: 'ogive' \| 'cone'; part?: string; lengthMm?: number }; fins?: { count: number; part?: string; rootChordMm?: number; tipChordMm?: number; spanMm?: number; sweepMm?: number; leadingEdgeFromNoseMm?: number; thicknessMm?: number }; lengthMm?: number }; launch?: { railM?: number; angleDeg?: number; siteAltitudeM?: number; windMs?: number }; recovery?: Array<{ cd: number; diameterMm: number; deploy?: 'apogee' \| `apogee+${number}` \| { atS: number }; inflateS?: number; part?: string; separates?: string[] }>; dryMassKg?: number; cgFromNoseMm?: number; minStabilityCal?: number; maxTimeS?: number; dtS?: number; name?: string }) => FlightStudyHandle` | Declare a model-rocket flight study, on a solid (`shape.flightStudy`) or, preferably, on an assembly (`arm.flightStudy`, the script must `return arm.model()`). |
| `tube(name, { from, to, via?, od?, wall, bendRadius, system?, material?, density?, flow? }) => Shape` | Bent tube between two ends: straight legs joined by constant-radius bends, built as one hollow solid in assembly space. |
| `tubeSpec({ minBendRadiusFactor?, minStraightBetweenBends?, minStraightAtEnd?, maxBendAngle?, clearance?: { default?, pairs? }, systems?: { [system]: { minBendRadiusFactor?, minStraightBetweenBends?, minStraightAtEnd?, maxBendAngle? } } }) => { id, metadata }` | Declare the rules every tube() in the script must meet. |
| `require(name: string, predicate: RequirementPredicate) => void` | Declare a named, kernel-measured requirement, reported in the `requirements` ledger every evaluation returns. |
| `clearance(a, b) => RequirementPredicate` | Minimum surface-to-surface BREP distance between two selections, mm. |
| `distance(a, b) => RequirementPredicate` | Distance between two selections, mm. |
| `mass(selection) => RequirementPredicate` | Mass of a body selection in kg. |
| `volume(selection) => RequirementPredicate` | Volume of a body selection in mm^3. |
| `centerOfMass(selection) => RequirementPredicate` | Centre of mass in mm. |
| `count(selection) => RequirementPredicate` | Number of resolved faces/edges in a selection. |
| `innerLoops(selection) => RequirementPredicate` | Largest inner-boundary-loop (cutout) count across selected faces. |
| `angle(a, b) => RequirementPredicate` | Angle between two selections' directions (face normal, edge tangent/axis or a body's principal axis), degrees. |
| `concentric(a, b) => RequirementPredicate` | Two selections share an axis: parallel axes and coincident centres. |
| `coplanar(a, b) => RequirementPredicate` | Two selections are coplanar: parallel normals and zero plane offset. |

## Parametrize

Declare editable dimensions and do arithmetic on them (JS operators throw on a ParamRef).

| Call | What it does |
|---|---|
| `param(name, defaultValue, meta?) => ParamRef` | Declare a symbolic editable parameter (a ParamRef the chain ops accept anywhere a number is expected); MCP `set_param({ ..., preview: true })` previews a change against declared intent by returning the diff_geometry summary plus the requirements-ledger and S1 binding diffs, without writing source, session or caches. |
| `params(decl) => { [name]: ParamRef \| TypedParamRef }` | Declare many params at once. |
| `meta(metadata) => void` | Set validated asset metadata for `asset_manifest`: name/title, description, authors, tags, sourceUrl and an SPDX-allowlisted content licence (default CC-BY-4.0, distinct from the kernelCAD package MIT licence). |
| `presets(presets) => void` | Declare named maps of parameter overrides for `asset_manifest`. |
| `configurations(sets) => void` | Declare named parameter sets for this part file. |
| `definePart({ shape, connectors? }) => Shape` | Publish the part solid and its numeric connector frames, and return that same shape. |
| `ParamRef.add(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value equals this ParamRef plus `other`. |
| `Shape.subtract(...others) => Shape` | Boolean difference (this minus others). |
| `Sketch.subtract(other: Sketch \| Sketch[]) => Promise<Sketch>` | 2D subtraction: this closed profile minus one or more other profiles, as a new Sketch. |
| `ParamRef.subtract(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value equals this ParamRef minus `other`. |
| `ParamRef.multiply(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value equals this ParamRef times `other`. |
| `ParamRef.divide(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value equals this ParamRef divided by `other`. |
| `ParamRef.negate() => ParamRef<number>` | Build a ParamRef whose value equals the unary negation of this ParamRef. |
| `ParamRef.min(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value is the smaller of this ParamRef and `other`. |
| `ParamRef.max(other: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef whose value is the larger of this ParamRef and `other`. |
| `ParamRef.abs() => ParamRef<number>` | Build a ParamRef whose value is the absolute value of this ParamRef. |
| `ParamRef.clamp(min: number \| ParamRef<number>, max: number \| ParamRef<number>) => ParamRef<number>` | Build a ParamRef clamped into `[min, max]`. |

## Import & export

Bring in vendor geometry, and write models back out. Use native BREP for exact kernelCAD transfers and STEP for exact exchange with other CAD systems. [IGES import](features/iges-import.md) returns a validated faceted B-rep.

| Call | What it does |
|---|---|
| `lib : { fromSTEP(path: string, opts?: { solid?: number }): Promise<Shape>; fromNativeCAD(path: string, opts?: { solid?: number }): Promise<Shape>; fromBREP(path: string): Promise<Shape>; fromSTL(path: string, opts?: { tolerance?: number; allowOpen?: boolean; maxTriangles?: number }): Promise<Shape>; from3MF(path: string, opts?: { tolerance?: number; maxTriangles?: number }): Promise<Shape>; fromOBJ(path: string, opts?: { tolerance?: number; maxTriangles?: number; allowOpen?: boolean }): Promise<Shape>; fromPLY(path: string, opts?: { tolerance?: number; maxTriangles?: number; allowOpen?: boolean }): Promise<Shape>; fromIGES(path: string, opts?: { tolerance?: number; maxTriangles?: number; linearDeflectionMm?: number; angularDeflectionRad?: number }): Promise<Shape>; meshFromSTL(path: string): Promise<Shape>; meshFromGLB(path: string, opts?: { units?: "auto" \| "mm" \| "m"; upAxis?: "y" \| "z" }): Promise<Shape>; fromDXF(path: string, opts?: { units?: LengthUnit; tolerance?: number }): Promise<Sketch[]>; fromSVG(path: string, opts?: { units?: LengthUnit; tolerance?: number; curveTolerance?: number }): Promise<Sketch[]>; findPart(query: string, opts?): Promise<FindPartResult>; fetchPart(idOrQuery: string, opts?): Promise<Shape>; part(request: { family: string; thread?: string; lengthMm?: number; detail?: "full" \| "envelope" }): Promise<Shape>; stack(request: { thread: string; gripMm: number; mode?: "screw" \| "bolt"; detail?: "full" \| "envelope"; protrusionPitches?: number }): Promise<{ lengthMm: number; protrusionMm?: number; screw: Shape }>; insert(shape: Shape, request: { diameterMm?: number; near?: Vec3; family: "socket-head-cap-screw" \| "button-head-cap-screw" \| "flat-head-countersunk" \| "hex-head-bolt-partial"; mode?: "screw" \| "bolt"; gripMm?: number; seat?: "auto" \| "none" \| "counterbore"; headAt?: Vec3; detail?: "full" \| "envelope"; protrusionPitches?: number }): Promise<{ shape: Shape; holes: Array<{ centerMm: Vec3; direction: Vec3; diameterMm: number; depthMm: number; thread: string; fit: "close" \| "normal" \| "loose"; lengthMm: number; protrusionMm?: number; screw: Shape; headWasher?: Shape; tailWasher?: Shape; nut?: Shape }> }>; fixture: FixtureParts; standard: StandardParts }` | Parts library namespace. |
| `Scene.toCompound() => Shape` | Groups bodies without booleaning. |

### GLB assembly rigs

GLB linear distances are metres by default, matching the glTF specification.
The writer scales kernelCAD millimetre geometry at the scene root, including
rig transforms, so a standard glTF viewer displays the authored physical size.
Set `units: 'mm'` only when the receiving tool reads
`asset.extras.kernelcad.units`; ordinary glTF viewers treat those raw values
as metres. `units: 'm'` is also available explicitly.

When a returned assembly scene has mates, GLB export defaults to a strict node
hierarchy. Revolute, prismatic, and cylindrical mates create `pivot:<mateName>`
nodes at the resolved connector frame; moving part meshes are offset beneath
those pivots so the solved pose remains unchanged. Fastened parts remain
grouped under their parent. A pivot’s local `+Z` axis follows the mate axis.

The asset-level `extras.kernelcad.rig` map records `type`, local `axis`,
`range`, and pivot `node`. Rotational `range` values are degrees; slide `range`
and cylindrical `slideRange` values are millimetres. Explicit absolute mate
limits are offset by the captured pose, so ranges are relative to the exported
rest pose (for example, limits `[0, 110]` at pose `35` become `[-35, 75]`).
Cylindrical entries identify both degrees of freedom with
`degreesOfFreedom: ['rotate', 'slide']`; the current solver poses its
secondary axial degree of freedom at zero. A mate driven by `coupleMates`
carries `coupling: { source, ratio }`, where `source` is the driving mate's rig
key; relative to the rest pose, its motion is `ratio` times the source motion,
so do not animate it independently. Loop-closing mates have
`closed: true`, are not nested, and generate a warning. Ball, planar, and
pin-slot mates are held fixed with a warning; GLB animation clips and IK are
not emitted. When a solved assembly is active, `asset_manifest` includes the
same `rig` map and `rigWarnings`, plus `stats` (triangles, sizeM in metres,
minUpM, materials, drawCalls, parts, hasRig, hasIk) matching GLB
`asset.extras.kernelcad.stats`. The params JSON helper can emit a
`{ params, rig }` envelope when given that map (without it, the legacy flat
knob JSON remains unchanged).

Set the GLB export option `hierarchy: 'flat'` to keep the historical flat
node list. See the [metre-scale handoff example](../examples/exports/glb-meter-handoff.kcad.ts)
and the original [hinge assembly example](../examples/assemblies/glb-rig-hinge.kcad.ts).

## Annotate & present

Present a model and declare drawing intent without changing its geometry: text, color, lighting, camera, motion, drawing GD&T, and review requirements.

| Call | What it does |
|---|---|
| `sketch : { text(content: string, opts: { size: Editable<number>; align?: "left" \| "center" \| "right"; position?: [Editable<number>, Editable<number>]; rotation?: Editable<number>; font?: string }): Sketch }` | Sketch primitives namespace. |
| `fontPath(p: string) => FontPath` | Brand a string as a font filesystem path (TTF). |
| `Shape.embossText(opts: { textContent: string; fontFamily?: string; size: Editable<number>; depth: Editable<number>; align?: 'left' \| 'center' \| 'right'; anchorU?: Editable<number>; anchorV?: Editable<number>; rotation?: Editable<number>; scaleMode?: 'original' \| 'native' \| 'bounds'; face: FaceSelector \| string }) => Shape` | Raise or recess text on a target face. |
| `Shape.color(name: ColorToken \| `#${string}` \| ColorParamRef) => Shape` | Set HUE ONLY: a role color (servo/gear/beam/shaft/plate/pin/frame/tool) or a literal `#rrggbb` hex, or a colour `param()` ref. |
| `Shape.finish(name: FinishToken \| MaterialGrade, opts?: { color?: string; face?: string }) => Shape` | PREFERRED way to make a part look like a real material. |
| `Shape.material(opts: PBRMaterial & { face?: string }) => Shape` | ADVANCED / renderer-level escape hatch exposing raw PBR floats for glass, clearcoat, anisotropy, and image textures when no `.finish()` token fits. |
| `Shape.wrapTexture(imageRef: TextureRef, projection: { type: 'flat'; onto?: 'xy' \| 'xz' \| 'yz' } \| { type: 'cylinder'; axis: [number, number, number] } \| { type: 'sphere' } \| { type: 'box' }) => Shape` | Project a bitmap (label, decal, logo) onto this shape without hand-authoring UVs. |
| `referenceImage(path: string, opts: { plane, anchor?, scale?, opacity?, flipU?, flipV? }) => ReferenceImageHandle` | Overlay a reference image on a plane for tracing or design review. |
| `setRenderEnvironment(spec: { preset?: 'studio' \| 'softbox' \| 'neutral' \| 'outdoor' \| 'warehouse'; url?: string; intensity?: number; rotation?: number }) => RenderEnvironmentHandle` | Set the HDRI / image-based-lighting environment for the rendered scene. |
| `setCameraTarget(x: number, y: number, z: number) => CameraTargetHandle` | Override the camera look-at target for `setRenderPose` and headless engineering renders. |
| `setCameraDistance(distance: number) => CameraTargetHandle` | Override the camera framing distance (mm from target). |
| `animationView(spec: { param: string; from: number; to: number; durationMs: number; fps?: number } \| { name?: string; tracks: Array<{ param: string; keys: Array<{ atMs: number; value: number; ease?: "linear" \| "step" \| "easeIn" \| "easeOut" \| "easeInOut" }> } \| { target: string; channel: "color" \| "emissive"; keys: Array<{ atMs: number; value: string; ease?: "linear" \| "step" \| "easeIn" \| "easeOut" \| "easeInOut" }> }>; fps?: number }) => AnimationViewHandle` | Declare an animation timeline for offline kinematic-motion MP4 capture. |
| `Shape.datum(label: string, face: FaceQuery) => Shape` | Declare datum `label` (one or two capitals, not I/O/Q) on the face `face` resolves to, for `svg-drawing` sheets. |
| `Shape.tolerance(spec: { type: 'position' \| 'flatness' \| 'perpendicularity' \| 'parallelism' \| 'concentricity' \| 'cylindricity'; value: number; face?: FaceQuery; edge?: EdgeQuery; datums?: string[]; modifier?: '⌀' \| 'M' \| 'S' }) => Shape` | Declare a geometric tolerance (feature control frame) on exactly one of `face` / `edge`, for `svg-drawing` sheets. |
| `Shape.dimension(spec: { id?: string; tol?: number \| { upper: number; lower: number } \| { plus: number; minus: number } } & ({ kind: 'linear'; from: Vec3 \| { edge: EdgeQuery } \| { face: FaceQuery }; to: Vec3 \| { edge: EdgeQuery } \| { face: FaceQuery }; label?: string } \| { kind: 'diameter' \| 'radius'; edge: EdgeQuery; label?: string } \| { kind: 'angular'; from: EdgeQuery; to: EdgeQuery; label?: string })) => Shape` | Declare a dimension to show on the 3D viewer model and on drawings. |
| `Shape.drawingReview(plan: DrawingReviewPlan) => Shape` | Declare required geometric callouts and engineering decisions for this shape and downstream exports. |
