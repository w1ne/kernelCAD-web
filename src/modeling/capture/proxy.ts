// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { DrawingReviewPlan } from '../../shared/intent/drawingReview';
import type { SheetMetalBeadOpts } from '../sheetMetalBead';
import type { FeatureId, PatternSpec, PlaneSpec, MirrorPlaneSpec, EditableVec3, Vec3 } from '../../shared/intent/types';
import { isValidScaleSpec, isValidPlaneSpec, isValidMirrorPlaneSpec, isValidEditableVec3, formatScalarForError } from '../../shared/intent/types';
import { KernelError } from '../../shared/intent/kernelError';
import { isMeshBackend } from '../../kernel/backends/meshBackend';
import { trackFullLower } from './fullLowerTracker';
import { invalidArgs } from '../../shared/intent/invalidArgs';
import { axisNameToVec } from '../../shared/intent/queryNormalize';
import { assertEmbossTextOptions } from './authoringFeatureRecords';
import type { ShapeTransform } from '../../shared/intent/featureRecord';
import type { CaptureSession } from './captureSession';
import type { Sketch } from './sketch';
import type { Curve3D } from './curveProxy';
import type { ProjectCurveSource, ProjectCurveSourcePlane } from '../../shared/intent/projectCurveRecord';
import { assertProjectCurveOptions } from './projectCurveOptions';
import { captureFilletIntersection } from './filletIntersectionCapture';
import { captureBooleanSplit } from './booleanSplitCapture';
import { captureSplitByPlane } from './splitByPlaneCapture';
import type { Scene } from '../validation/scene';
import { captureMoveFaces, captureOffsetFaces, type CanonicalFace, type FaceEditInput, type FaceSelector } from './faceEditCapture';
import type { EdgeQuery, FaceQuery, EdgeSegment } from '../../kernel/backends/occt/edgeQueries';
import type { Query, EdgeMarker, FaceMarker } from '../../kernel/naming/query';
import type { EditableCutoutOpts } from '../validation/cutoutValidation';
import type { EditablePadOpts } from '../validation/padValidation';
import { captureCutout, capturePad } from './profileCapture';
import { captureLattice, type LatticeOptions } from '../lattice/latticeCapture';
import { isParamRef, isTypedParamRef, type Editable, type TypedParamRef } from '../../shared/runtime/paramRef';
import { currentValue, paramValue, toParam, toVec3Param } from '../../shared/runtime/editableHelpers';
import { Transform } from '../../shared/runtime/se3';
import type { ColorToken } from '../../shared/render/palette';
import type { FinishToken } from '../../shared/render/finishes';
import type { AnyMaterialName } from '../../shared/materials/engineeringMaterials';
import type { PBRMaterial } from '../../shared/intent/material';
import type { TextureRef } from '../../shared/intent/textureRef';
import type { TextureProjection } from '../../shared/intent/textureProjection';
import { validateBendArgs } from '../sheetMetal';
import type { Region } from '../../shared/intent/region';
import type { DrawingDimensionSpec, DrawingToleranceSpec } from '../../shared/intent/drawingGdtRecord';
import type { FeaStudyHandle, FeaStudyMetadata, FeaStudySpec } from '../../shared/intent/feaStudyRecord';
import type { CfdStudyHandle, CfdStudySpec } from '../../shared/intent/cfdStudyRecord';
import { captureCfdStudy } from './cfdStudyRecord';
import type { FlightStudyHandle, FlightStudySpec } from '../../shared/intent/flightStudyRecord';
import { captureFlightStudy } from './flightStudyRecord';
import {
  type FilletContinuity, isFilletContinuity,
} from '../../shared/intent/filletContinuityRecord';

import { NONFINITE_TRANSFORM_GUIDANCE, invalidEditableVec3Components, invalidTransformVec3Error } from './transformGuards';

export type EdgeSelector =
  | EdgeQuery
  | EdgeSegment
  | EdgeSegment[]
  // Every edge of one face: a canonical name / label, a FaceQuery
  // ({ face: { atZ: 0 } }) or a Query DSL face (kc.q.face(...)).
  | { face: FaceQuery | CanonicalFace | string | Query<FaceMarker> | Query<unknown> }
  // A canonical face name / face label (all edges of that face), an
  // `@kc[<feature>/edge/e<N>]` / `@kc[<feature>/face/<name>]` ref string as
  // printed by inspect, or an `@kcq[...]` Query DSL string.
  | CanonicalFace
  | string
  // Several `@kc[<feature>/edge/e<N>]` refs.
  | string[]
  // Q8 — Query DSL value (kc.q.edge(...) etc) reaches every edge-feature
  // lowerer through the same {edges} slot. Captured at append-time and
  // dispatched through the Q3 evaluator at lower-time.
  | Query<EdgeMarker>
  | Query<unknown>
  | undefined;

export type { FaceSelector };

export interface ProjectCurveClosedOptions {
  source: ProjectCurveSource;
  face: FaceSelector | CanonicalFace | string;
  scaleMode?: 'original' | 'native' | 'bounds';
  asEdge?: false;
}

export interface ProjectCurveOpenOptions {
  source: Extract<ProjectCurveSource, { kind: 'sketchCommands' }>;
  face: FaceSelector | CanonicalFace | string;
  asEdge: true;
  sourcePlane: ProjectCurveSourcePlane;
  direction: Vec3;
}

/**
 * IMPORTANT — drift sentinel contract:
 * Adding a public method to `Sketch`, `PathBuilder`, or `Shape` requires
 * also updating `src/mcp/tools/listApi.ts` (in `SKETCH_METHODS`,
 * `PATH_BUILDER_METHODS`, or `SHAPE_METHODS` respectively). The drift
 * sentinel test at `tests/integration/mcp/listApi.driftSentinel.test.ts`
 * fails CI when `Object.getOwnPropertyNames(<Class>.prototype)` doesn't
 * match the advertised array. This guards agent discoverability — methods
 * not in `list_api` are invisible to MCP clients.
 */
import {
  validateMaterialBaseColor,
  assertMaterialOptionKeys,
  resolveMaterialFaceLabel,
  cleanMaterialScalars,
  cleanMaterialAttenuation,
  cleanMaterialAnisotropyRotation,
  cleanMaterialTextures,
  assignMaterialMetadata,
  resolveFinishPbr,
  assertWrapTextureArgs,
  existingMaterialBaseColor,
  attachTextureProjection,
  unresolvedColorWarning,
} from './proxyMaterial';
import { sectionSketchOf, faceSketchOf, silhouetteOf, projectOpenCurveOf } from './proxyDerivedSketch';
import type { ThreadedHoleOpts } from './threadedHole';
import type { HoleCallOpts, HolesCallOpts } from '../validation/holeThreadSugar';
import { captureHole, captureHoles, captureThreadedHole } from './proxyHoleMethods';
import {
  validateGridPatternAxis,
  validateGridPatternOpts,
  validateLinearPatternOpts,
  validateCircularPatternOpts,
  assertScalarEdgeValue, assertFilletEndRadius, resolveShellRequest,
} from './proxyFeatureChain';
import { validateChamferLegOptions } from './chamferLegOptions';
import { assertFilletOptions } from './filletOptions';
import { assertFinishOptions } from './finishOptions';
import { assertPlacementOptions } from './placementOptions';


const PLANE_SPEC_KEYS = new Set(['plane', 'offset']);
const MIRROR_VECTOR_PLANE_KEYS = new Set(['origin', 'normal']);

// A misspelled offset (`ofset`, `distance`) used to be dropped, mirroring
// across the cardinal plane through the origin with no diagnostic.
function rejectUnknownPlaneKeys(method: 'mirror' | 'reflect', plane: unknown, featureId: FeatureId): void {
  if (typeof plane !== 'object' || plane === null || Array.isArray(plane)) return;
  const value = plane as Record<string, unknown>;
  const vectorPlane = method === 'mirror' && (Object.hasOwn(value, 'origin') || Object.hasOwn(value, 'normal'));
  const allowedKeys = vectorPlane ? MIRROR_VECTOR_PLANE_KEYS : PLANE_SPEC_KEYS;
  for (const key of Object.keys(plane)) {
    if (!allowedKeys.has(key)) {
      invalidArgs({
        api: vectorPlane ? 'mirror({ origin, normal })' : `${method}({ plane, offset })`,
        path: `plane.${key}`,
        gotText: `an unknown option '${key}'`,
        requires: vectorPlane ? 'only origin and normal' : 'only plane and offset',
        example: vectorPlane
          ? 'half.mirror({ origin: [0, 0, 0], normal: [1, 1, 0] })'
          : `box(20, 20, 20).${method}({ plane: 'yz', offset: 5 })`,
        featureId,
      });
    }
  }
}

export class Shape {
  /** The feature record this handle stands for. Transforms return a new
   *  handle; reading `id` of an older handle yields a copy of the record as
   *  that handle saw it (see `CaptureSession.applyVersionedOp`). */
  declare readonly id: FeatureId;
  private readonly recordId: FeatureId;
  private readonly version: number;
  private session: CaptureSession;

  // Lazy lowered backend — cached per-Shape so consecutive selectEdges /
  // selectEdge calls don't re-run RecomputeEngine.run() against the full
  // record list. Invalidated by record-count growth, a transform appended
  // to this shape, or a param-table change (`lowerInputsKey`).
  private _loweredBackend?: import('../../kernel/backends/occt/occtBackend').OcctBackend;
  private _loweredMeshBackend?: import('../../kernel/backends/meshBackend').MeshBackend;
  private _loweredAtRecordCount?: number;
  private _loweredAtTransformCount?: number;
  private _loweredAtInputsKey?: string;

  constructor(id: FeatureId, session: CaptureSession, version?: number) {
    this.recordId = id;
    this.session = session;
    this.version = version ?? session.headVersion?.(id) ?? 0;
    // An own accessor rather than a prototype getter: the list_api drift
    // sentinel enumerates `Shape.prototype` as the public method list.
    Object.defineProperty(this, 'id', {
      enumerable: true,
      get: () => this.session.resolveHandle?.(this.recordId, this.version) ?? this.recordId,
    });
  }

  translate(x: Editable<number>, y: Editable<number>, z: Editable<number>): Shape;
  /** A single `[x, y, z]` vector is the same call. */
  translate(vector: EditableVec3): Shape;
  translate(x: Editable<number> | EditableVec3, y?: Editable<number>, z?: Editable<number>): Shape {
    const vector: EditableVec3 = Array.isArray(x) && y === undefined && z === undefined
      ? (x as EditableVec3)
      : [x as Editable<number>, y as Editable<number>, z as Editable<number>];
    const issues = invalidEditableVec3Components(vector, this.session.paramTable);
    if (!isValidEditableVec3(vector) || issues.length > 0) {
      throw invalidTransformVec3Error('translate', 'Translate vector', vector, this.recordId, this.session.paramTable);
    }
    return this.session.applyVersionedOp(this.recordId, this.version, {
      kind: 'transform', t: { op: 'translate', vec: toVec3Param(vector, 'mm') },
    });
  }

  rotate(
    axis: EditableVec3,
    degrees: Editable<number>,
    pivot?: EditableVec3,
  ): Shape {
    const axisIssues = invalidEditableVec3Components(axis, this.session.paramTable);
    if (!isValidEditableVec3(axis) || axisIssues.length > 0) {
      throw invalidTransformVec3Error('rotate-axis', 'Rotate axis', axis, this.recordId, this.session.paramTable);
    }
    if (typeof degrees !== 'number' && !isParamRef(degrees)) {
      throw new KernelError(
        'feature.invalid-args',
        `Rotate degrees must be a finite number or ParamRef; got ${formatScalarForError(degrees)}.`,
        this.recordId,
        `invalid-args.rotate.degrees.nonfinite — ${NONFINITE_TRANSFORM_GUIDANCE}`,
      );
    }
    let resolvedDegrees: number;
    try {
      resolvedDegrees = currentValue(degrees, this.session.paramTable);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new KernelError(
        'feature.invalid-args',
        `Rotate degrees could not be resolved from ${formatScalarForError(degrees)}: ${reason}.`,
        this.recordId,
        `invalid-args.rotate.degrees.nonfinite — ${NONFINITE_TRANSFORM_GUIDANCE}`,
      );
    }
    if (!Number.isFinite(resolvedDegrees)) {
      throw new KernelError(
        'feature.invalid-args',
        `Rotate degrees must resolve to a finite number; got ${isParamRef(degrees) ? `ParamRef(${degrees.$param}) resolves to ${formatScalarForError(resolvedDegrees)}` : formatScalarForError(resolvedDegrees)}.`,
        this.recordId,
        `invalid-args.rotate.degrees.nonfinite — ${NONFINITE_TRANSFORM_GUIDANCE}`,
      );
    }
    if (pivot !== undefined) {
      const pivotIssues = invalidEditableVec3Components(pivot, this.session.paramTable);
      if (!isValidEditableVec3(pivot) || pivotIssues.length > 0) {
        throw invalidTransformVec3Error('rotate-pivot', 'Rotate pivot', pivot, this.recordId, this.session.paramTable);
      }
    }
    const transform: ShapeTransform = pivot === undefined
      ? { op: 'rotateAxis', axis: toVec3Param(axis, 'unitless'), degrees: toParam(degrees, 'deg') }
      : { op: 'rotateAxis', axis: toVec3Param(axis, 'unitless'), degrees: toParam(degrees, 'deg'), pivot: toVec3Param(pivot, 'mm') };
    return this.session.applyVersionedOp(this.recordId, this.version, { kind: 'transform', t: transform });
  }

  /** Rotate `degrees` around the world X axis. Thin alias for
   *  `.rotate([1, 0, 0], degrees, pivot?)` — same validation, same
   *  ShapeTransform record, same ParamRef support. */
  rotateX(degrees: Editable<number>, pivot?: EditableVec3): Shape {
    return this.rotate([1, 0, 0], degrees, pivot);
  }

  /** Rotate `degrees` around the world Y axis. Thin alias for
   *  `.rotate([0, 1, 0], degrees, pivot?)`. */
  rotateY(degrees: Editable<number>, pivot?: EditableVec3): Shape {
    return this.rotate([0, 1, 0], degrees, pivot);
  }

  /** Rotate `degrees` around the world Z axis. Thin alias for
   *  `.rotate([0, 0, 1], degrees, pivot?)`. */
  rotateZ(degrees: Editable<number>, pivot?: EditableVec3): Shape {
    return this.rotate([0, 0, 1], degrees, pivot);
  }

  /**
   * Apply an SE(3) Transform to this shape. Decomposes the transform into
   * one rotate + one translate component (T = Translate · Rotate) and
   * appends them to this shape's transform stack. The lowerer applies them
   * via the existing translate / rotateAxis ShapeTransform pipes — no new
   * lowerer code path.
   *
   * For an identity rotation, only the translate is appended.
   * For a pure rotation (zero translation), only the rotate is appended.
   * For an identity transform (no rotation, no translation), nothing is
   * appended.
   */
  transform(t: Transform): Shape {
    const { translate, rotateAxis, rotateDeg } = t.decomposeToTranslateAndRotate();
    const rotated = rotateDeg !== 0
      ? this.rotate([rotateAxis[0], rotateAxis[1], rotateAxis[2]], rotateDeg)
      : this;
    return translate[0] !== 0 || translate[1] !== 0 || translate[2] !== 0
      ? rotated.translate(translate[0], translate[1], translate[2])
      : rotated;
  }

  /**
   * Tag this shape with a role-based color token (resolved by the renderer
   * via ROLE_PALETTE) or a literal `#rrggbb` hex color. Stored on the
   * underlying FeatureRecord.metadata.color; lowerer/exports ignore it.
   *
   * Color identity dies at boolean operations — `a.color('servo').union(b)`
   * produces a new Shape with no color. Color lives at the LEAF-PART level;
   * for an assembly, color each part individually before the assembly's
   * solvedModel() unions them for export.
   */
  /**
   * Declare a linear-static structural study on this shape: where it is held,
   * what pushes on it, what it is made of, and (optionally) the safety factor
   * the design has to clear.
   *
   * Declaration-only — this registers a virtual record and returns a handle,
   * not a Shape, so it never joins the geometry chain. The solve happens in
   * the FEA runner (`run_fea`, and the evaluate-time gate when
   * `minSafetyFactor` is declared), which reads this record and the shape it
   * points at.
   *
   * ```ts
   * const beam = box(200, 20, 10);
   * beam.feaStudy({
   *   material: 'mild-steel',
   *   fixed: { atX: 0 },
   *   loads: [{ faces: { atX: 200 }, force: [0, 0, -250] }],
   *   minSafetyFactor: 2,
   * });
   * return beam;
   * ```
   *
   * `fixed` and `loads[].faces` take the same selectors as the rest of the
   * API: a `FaceQuery` object, or a `@kc[...]` face ref from `list_faces`.
   * Forces are TOTALS in newtons over the selected faces, not per node.
   *
   * For a load that comes from motion, pass
   * `loadsFrom: { motion, part }` instead of `loads`. `motion` is the result
   * of `kinematic.motionLoad(arm, opts)`; the study takes that part's worst
   * sampled joint wrench (a joint-moment or section-bending proxy, named in
   * the result), applies its force and moment as a remote load at the joint
   * origin, and records the pose in the summary and the ledger. An empty
   * motion result or an unloaded part throws rather than reporting a pass.
   *
   * Malformed declarations throw `feature.invalid-args` at capture time; an
   * unknown material grade throws with the valid grades named. Selectors that
   * match no face surface as `fea.study.fixed-unresolved` /
   * `fea.study.load-unresolved` when the study runs, because resolving them
   * needs lowered geometry.
   */
  feaStudy(spec: FeaStudySpec): FeaStudyHandle {
    const id = this.session.addFeaStudy(spec, { kind: 'feature', id: this.id });
    const record = this.session.getRecords().find(r => r.id === id)!;
    return { id, metadata: record.metadata as unknown as FeaStudyMetadata };
  }

  /**
   * Declare a steady incompressible CFD study (OpenFOAM simpleFoam) on this
   * solid. Declaration-only, like `feaStudy`; `run_cfd` runs it.
   *
   * ```ts
   * const pipe = cylinder(200, 7).rotate([0, 1, 0], 90).subtract(cylinder(200, 5).rotate([0, 1, 0], 90));
   * pipe.cfdStudy({ flow: 'internal', fluid: 'water', inlet: { atX: 0 }, outlet: { atX: 200 }, velocity: 0.002 });
   * return pipe;
   * ```
   *
   * Internal flow fills the part's channels (they must open flush onto its
   * bounding box) between `inlet` and `outlet`, named on the FLUID volume;
   * external flow puts a box of fluid around the part. Malformed fields throw
   * `feature.invalid-args` at capture.
   */
  cfdStudy(spec: CfdStudySpec): CfdStudyHandle {
    return captureCfdStudy(this.session, spec, this.id);
  }

  /**
   * Declare a model-rocket flight study on this solid (the whole rocket as
   * one body). Declaration-only, like `feaStudy`; `run_flight` runs it, and a
   * declared `minStabilityCal` makes evaluate fail with
   * `flight.stability.below-min` when the Barrowman static margin is lower.
   * For a rocket built from parts, prefer `arm.flightStudy` (mass and CG per
   * part, CG shift as the motor burns).
   *
   * ```ts
   * rocket.flightStudy({
   *   motor: { thrustCurve: [[0, 0], [0.1, 30], [1.9, 12], [2.1, 0]], totalMassKg: 0.062, propellantKg: 0.03 },
   *   aero: { cd: 0.55, refDiameterMm: 42, fins: { count: 3 } },
   *   launch: { railM: 1.5, siteAltitudeM: 120 },
   *   recovery: [{ cd: 1.5, diameterMm: 450, deploy: 'apogee+1' }],
   *   dryMassKg: 0.285,
   *   minStabilityCal: 1,
   * });
   * ```
   *
   * Malformed fields throw `feature.invalid-args` at capture.
   */
  flightStudy(spec: FlightStudySpec): FlightStudyHandle {
    return captureFlightStudy(this.session, spec, { shapeId: this.id });
  }

  /**
   * Declare datum `label` on the face `face` resolves to, for engineering
   * drawings. Declaration-only: registers a virtual record bound to this shape
   * and returns this same shape, so it chains without joining the geometry.
   *
   * ```ts
   * const plate = box(80, 50, 10).datum('A', { atZ: 0 });
   * return plate;
   * ```
   *
   * The `svg-drawing` exporter draws the datum feature symbol. With
   * `autoAnnotate` on, the letter is pinned to this face and the remaining
   * datums are derived around it. The query resolves against the exported
   * geometry; a miss fails the export with `drawing.datum.unresolved`.
   * A malformed letter or a letter already declared throws
   * `feature.invalid-args` at capture.
   */
  datum(label: string, face: FaceQuery): Shape {
    this.session.addDrawingDatum(label, face, { kind: 'feature', id: this.id });
    return this;
  }

  /**
   * Declare a geometric tolerance (a feature control frame) on a face or edge,
   * for engineering drawings. Declaration-only, returns this same shape.
   *
   * ```ts
   * const plate = box(80, 50, 10)
   *   .subtract(cylinder(12, 3.25).translate(40, 25, -1))
   *   .tolerance({ type: 'position', value: 0.05, modifier: '⌀',
   *                edge: { ofCurveType: 'CIRCLE', near: [40, 25, 10] }, datums: ['A', 'B', 'C'] });
   * return plate;
   * ```
   *
   * With `autoAnnotate` on, a declared tolerance replaces the automatic one of
   * the same type on the same feature (a grouped hole pattern counts as one
   * feature). Form tolerances (`flatness`, `cylindricity`) take no datums.
   * Malformed declarations throw `feature.invalid-args` at capture; a query
   * that misses the exported geometry fails the export with
   * `drawing.tolerance.feature-unresolved`.
   */
  tolerance(spec: DrawingToleranceSpec): Shape {
    this.session.addDrawingTolerance(spec, { kind: 'feature', id: this.id });
    return this;
  }

  /**
   * Declare a dimension to show on the 3D model and on drawings.
   * Declaration-only, returns this same shape.
   *
   * ```ts
   * const plate = box(80, 50, 10)
   *   .subtract(cylinder(2.5, 20).translate(20, 25, -5))
   *   .subtract(cylinder(2.5, 20).translate(60, 25, -5))
   *   .dimension({ kind: 'linear', from: { edge: { ofCurveType: 'CIRCLE', near: [20, 25, 10] } },
   *                to: { edge: { ofCurveType: 'CIRCLE', near: [60, 25, 10] } }, label: 'hole spacing' });
   * return plate;
   * ```
   *
   * Optional `tol` is a bilateral ±mm number, `{ upper, lower }` signed
   * deviations, or `{ plus, minus }` magnitudes. `analyze_tolerance_stack`
   * reads it. A fit class such as `'H7'` is refused.
   */
  dimension(spec: DrawingDimensionSpec): Shape {
    this.session.addDrawingDimension(spec, { kind: 'feature', id: this.id });
    return this;
  }

  /** Declare required callouts and engineering decisions, without changing geometry. */
  drawingReview(plan: DrawingReviewPlan): Shape {
    this.session.addDrawingReview(plan, { kind: 'feature', id: this.id });
    return this;
  }

  /** A colour `param()` ref is accepted directly (its '#rrggbb' value is used). */
  color(name: ColorToken | `#${string}` | TypedParamRef<string>): Shape {
    if (!this.session.getRecords().some(r => r.id === this.recordId)) {
      throw new KernelError(
        'feature.invalid-args',
        `Shape.color: feature record '${this.recordId}' not found in session.`,
        this.recordId,
        'invalid-args.color.unknown-record — call .color() on a Shape produced by the current session.',
      );
    }
    const value = isTypedParamRef(name) ? name.value : name;
    const colored = this.session.applyVersionedOp(this.recordId, this.version, { kind: 'color', value });
    const warning = unresolvedColorWarning(value, colored.id);
    if (warning !== undefined) this.session.warnings.push(warning);
    return colored;
  }

  /**
   * Apply a PBR material to this shape. Material lives at the leaf-shape
   * level; identity dies at boolean operations (same as `.color()`).
   *
   * **Core fields** (all optional except `baseColor`):
   * - `baseColor`: CSS color string or role token. Required, non-empty.
   * - `metalness`, `roughness`: `[0, 1]` (clamped).
   * - `clearcoat`, `clearcoatRoughness`, `sheen`, `transmission`: `[0, 1]`.
   * - `ior`: `[1.0, 2.5]` (clamped).
   *
   * **Glass (volume absorption)** — populated when `transmission > 0`:
   * - `thickness`: world units (mm); non-negative, finite.
   * - `attenuationColor`: CSS color string for through-body tint.
   * - `attenuationDistance`: mm at which `attenuationColor` is fully reached;
   *   positive finite, or `Infinity` to disable absorption.
   * The renderer auto-loads a neutral studio HDRI when any material in the
   * scene has `transmission > 0` (no `setRenderEnvironment()` call needed).
   *
   * **Anisotropic specular** — brushed metals, hairline finishes:
   * - `anisotropy`: `[0, 1]` (clamped). 0 = isotropic (default).
   * - `anisotropyRotation`: degrees; normalized to `[0, 360)`. A soft
   *   `feature.material.anisotropy-rotation-normalized` warning is emitted
   *   when the input falls outside `[0, 360)`.
   *
   * **Image-texture maps** — `textures` accepts up to six optional slots:
   * `albedo` / `normal` / `roughness` / `metalness` / `anisotropy` / `emissive`.
   * Each is a `TextureRef` with `path` (required, non-empty), and optional
   * `repeat`, `offset`, `rotation` (degrees). Paths resolve relative to the
   * script file; `https://` URLs are fetched once and sha256-cached at
   * `~/.cache/kernelcad/textures/`. Supported formats: `.png`, `.jpg`,
   * `.jpeg`, `.webp`. Maximum dimension 8192px (hard error); ≥ 2048px emits a
   * soft warning.
   *
   * Clamped numeric fields emit `feature.material.value-clamped`. Negative
   * `thickness` throws `feature.material.thickness-negative`. Texture path
   * problems surface as `feature.material.texture-not-found` /
   * `texture-unsupported-format` / `texture-oversize-error`. An unknown
   * `opts` key (`metalnes`, `colour`, `textureProjection`) throws
   * `feature.invalid-args`.
   *
   * Per-face form: passing `face: '<label>'` applies the material to faces
   * matching that label only. The label must resolve against an upstream
   * `metadata.faceLabels` entry (declared on a creating op like
   * `box(..., { faceLabels: { rim: 'top' } })`). Calls accumulate on the
   * record's `metadata.materialByLabel` map; subsequent calls with the same
   * `face` overwrite. A call with no `face` sets the whole-shape default
   * (applies to faces not matched by any per-face entry). Labels that fail
   * to resolve at mesh time emit a soft `feature.material.face-label-no-match`
   * warning — the build continues with the unmatched faces using the
   * shape-level default.
   */
  material(opts: PBRMaterial & { face?: string }): Shape {
    validateMaterialBaseColor(opts, this.id);
    assertMaterialOptionKeys(opts, this.id);
    const faceLabel = resolveMaterialFaceLabel(opts, this.id);
    const state = cleanMaterialScalars(opts, this.id);

    cleanMaterialAttenuation(opts, this.id, state);
    cleanMaterialAnisotropyRotation(opts, this.id, state, this.session.warnings);
    const textures = cleanMaterialTextures(opts, this.id);
    if (textures !== undefined) state.cleaned.textures = textures;

    assignMaterialMetadata(this.session, this.id, faceLabel, state.cleaned);

    if (state.anyClamped) {
      this.session.warnings.push({
        code: 'feature.material.value-clamped',
        hint: 'Numeric PBR fields are clamped to [0, 1] (ior to [1.0, 2.5]).',
        message: 'Shape.material: numeric fields were clamped to allowed ranges.',
        recordId: this.id,
        phase: 'build',
      });
    }

    return this;
  }

  /**
   * Apply a named surface finish — the front door for making a part look like
   * a real material. `.finish('anodized-black')` expands a curated token to
   * concrete PBR floats and writes the SAME `metadata.material` record
   * `.material({...})` produces, so the renderer and every exporter consume it
   * unchanged.
   *
   * Prefer this over `.material({ metalness, roughness, ... })`: you name the
   * material ("brass", "matte ABS", "tinted glass"), not the BRDF blend factors.
   * Reach for `.material()` only for glass/clearcoat/anisotropy/textures that no
   * finish token covers (see that method's docs — it is the advanced tier).
   *
   * The three appearance verbs and how they compose on one leaf:
   *   - `.color(token | '#hex')` — HUE ONLY. Writes `metadata.color`.
   *   - `.finish(name, { color? })` — hue + surface character. Writes `metadata.material`.
   *   - `.material({...})` — raw PBR escape hatch. Also writes `metadata.material`.
   * Precedence: a `metadata.material` record (from `.finish()` OR `.material()`)
   * overrides a `.color()` hue at render time. `.finish()` and `.material()`
   * target the same slot, so on one leaf it is last-write-wins between them. To
   * TINT a finish, pass `{ color }` here rather than layering `.color()` under
   * it — the layered hue would be shadowed.
   *
   * @param name  a finish token, or an engineering material name (`mild-steel`,
   *              `aluminum-6061`, `nylon`, alias `aluminum`, …) which applies
   *              that material's default finish — the same name `arm.part({
   *              material })` and `feaStudy({ material })` take. An unknown
   *              name, or a material with no finish (`petg`), throws
   *              `feature.finish.unknown-token` (no silent fallback).
   * @param opts.color  override the hue while keeping the finish's surface
   *              character. Meaningful for paints / ABS / anodising; accepted
   *              but off for raw metals (the metal is its colour).
   * @param opts.face   apply to faces matching an upstream `faceLabels` entry
   *              only, exactly like `.material({ face })`.
   *              Any other `opts` key throws `feature.invalid-args`
   *              (`colour` is not `color`).
   *
   * Same lifecycle as `.color()` / `.material()`: the finish lives on the
   * record it is applied to. For one part of one material, build the
   * geometry first (fuse bosses, ribs, segments) and call `.finish()` ONCE on
   * the result. Finish separate leaves only when they differ (an inlay,
   * over-mould or second material) or are separate members: two operands
   * finished with the same material that overlap in a `union()` are reported
   * as `union.member-overlap`.
   */
  finish(name: FinishToken | AnyMaterialName, opts?: { color?: string | TypedParamRef<string>; face?: string }): Shape {
    if (opts !== undefined) assertFinishOptions(opts, this.id);
    const pbr = resolveFinishPbr(name, opts?.color, this.id);
    return this.material(opts?.face !== undefined ? { ...pbr, face: opts.face } : pbr);
  }

  /**
   * Wrap an image onto this shape's surface as an albedo texture, with UVs
   * derived from a projection strategy rather than authored by hand.
   * Render-only: geometry is unchanged (`wrapTexture` never adds material
   * to the mesh). For an engraved / embossed image use `projectCurve` plus
   * a sketch-based emboss/engrave feature instead.
   *
   * UVs are NOT computed here — `wrapTexture` only records the image
   * reference and the projection strategy on `metadata.material`. The real
   * (u, v) pairs are derived downstream, at mesh/export time, from the
   * shape's FINAL world-space vertex positions (`computeProjectedUVs`), so
   * the wrap survives any `.translate()` / `.rotate()` / boolean applied
   * after this call — unlike UVs baked in at wrap time, which a later
   * transform would leave stale.
   *
   * Projections: `{ type: 'flat', onto? }` (planar onto a principal
   * plane), `{ type: 'cylinder', axis }` (wraps around an axis — labels,
   * cans, tubes), `{ type: 'sphere' }`, `{ type: 'box' }` (six-sided
   * triplanar).
   *
   * Targets the same `metadata.material` slot as `.finish()` / `.material()`
   * — last-write-wins, same convention those two already have with each
   * other. `wrapTexture` keeps a previously-set `baseColor` (so the
   * texture layers on a tinted base rather than resetting to white) but,
   * like any `.material()` call, does NOT preserve other PBR floats
   * (roughness, metalness, ...) from an earlier `.finish()` — call
   * `wrapTexture` FIRST, then `.material({...})` for extra PBR floats, if
   * you need both. Identity dies at booleans, same as `.material()`.
   *
   * @param imageRef  `{ path, repeat?, offset?, rotation? }` — same
   *   `TextureRef` shape as `.material({ textures: { albedo } })`. A bad
   *   path throws `feature.material.texture-not-found` /
   *   `-unsupported-format` at load time (mesh/export), not here.
   * @param projection  one of the four projection records above.
   */
  wrapTexture(imageRef: TextureRef, projection: TextureProjection): Shape {
    assertWrapTextureArgs(imageRef, projection, this.id);
    // Keep an already-authored baseColor so the albedo texture layers on top
    // (material() requires baseColor; white matches the glTF default).
    this.material({ baseColor: existingMaterialBaseColor(this.session, this.id) ?? '#ffffff', textures: { albedo: imageRef } });
    attachTextureProjection(this.session, this.id, projection);

    return this;
  }

  /**
   * Orient this shape so its current +Z axis aligns with the supplied
   * direction vector. Sugar over .rotate() — preferred for cross-axis
   * cylinders / axles where .rotate([1, 0, 0], 90) is error-prone.
   *
   * The axis is treated as a direction; magnitude is ignored (normalized
   * internally). Antipodal case ([0, 0, -1]) is handled deterministically
   * (180° around X). Identity case ([0, 0, 1]) is a no-op (no rotation
   * appended).
   */
  alongAxis(axis: [number, number, number]): Shape {
    const len = Math.hypot(axis[0], axis[1], axis[2]);
    if (len === 0 || !Number.isFinite(len)) {
      throw new KernelError(
        'feature.invalid-args',
        `Shape.alongAxis: axis must be a non-zero finite Vec3; got [${axis[0]}, ${axis[1]}, ${axis[2]}].`,
        this.id,
        'invalid-args.alongAxis.zero — provide a non-zero direction vector.',
      );
    }
    const ax = axis[0] / len;
    const ay = axis[1] / len;
    const az = axis[2] / len;
    // Identity: already +Z.
    if (Math.abs(az - 1) < 1e-9 && Math.abs(ax) < 1e-9 && Math.abs(ay) < 1e-9) {
      return this;
    }
    // Antipodal: rotate 180° around X (deterministic choice).
    if (Math.abs(az + 1) < 1e-9 && Math.abs(ax) < 1e-9 && Math.abs(ay) < 1e-9) {
      return this.rotate([1, 0, 0], 180);
    }
    // General: rotate around (Z × axis) by acos(Z · axis).
    // Z × axis = [0, 0, 1] × [ax, ay, az] = [-ay, ax, 0].
    const rx = -ay;
    const ry = ax;
    const rz = 0;
    const angleRad = Math.acos(Math.min(1, Math.max(-1, az)));
    const angleDeg = angleRad * 180 / Math.PI;
    return this.rotate([rx, ry, rz], angleDeg);
  }

  /**
   * Scale this shape uniformly (single positive number or numeric ParamRef) or
   * per-axis (Vec3 — sx/sy/sz). All resolved factors must be positive and finite.
   *
   * Two call shapes are accepted:
   *   - `.scale(2)`           — uniform
   *   - `.scale(hexSize)`     — uniform, editable ParamRef
   *   - `.scale([2, 1, 1])`   — per-axis Vec3 form (each factor may be editable)
   *   - `.scale(2, 2, 2)`     — legacy multi-arg form
   *
   * The Vec3 form is the canonical agent-facing way to request non-uniform
   * scale. Capture stores per-axis components in the FeatureRecord's
   * transform stack (`{ op: 'scale', sx, sy, sz }`), so face refs survive
   * because OCCT preserves topology under any affine transform (audited at
   * `tests/unit/intent/faceRefScaleAudit.test.ts`).
   *
   * BACKEND LIMITATION (2026-05-09): the lowerer can only honor uniform
   * scale today because `replicad-opencascadejs` does not export
   * `BRepBuilderAPI_GTransform`. A non-uniform Vec3 still captures cleanly,
   * but lowering will emit a `feature.kernel-failed` diagnostic. Track via
   * the TODO in `src/backends/occt/occtLowerer.ts` near the scale dispatch.
   */
  scale(factor: Editable<number> | [Editable<number>, Editable<number>, Editable<number>]): Shape;
  scale(sx: Editable<number>, sy: Editable<number>, sz: Editable<number>): Shape;
  scale(
    factorOrSx: Editable<number> | [Editable<number>, Editable<number>, Editable<number>],
    sy?: Editable<number>,
    sz?: Editable<number>,
  ): Shape {
    // Normalize the three call shapes into a single ScaleSpec.
    const scaleSpec = Array.isArray(factorOrSx)
      ? factorOrSx
      : (sy !== undefined || sz !== undefined)
        ? [factorOrSx, sy ?? factorOrSx, sz ?? factorOrSx] as [Editable<number>, Editable<number>, Editable<number>]
        : factorOrSx;

    if (!isValidScaleSpec(scaleSpec)) {
      throw new KernelError(
        'feature.invalid-args',
        `Scale factor must be a positive finite number, or a Vec3 of three positive finite numbers; got ${formatScalarForError(scaleSpec)}.`,
        this.recordId,
        'invalid-args.scale.zero — provide positive finite scale factors.',
      );
    }

    const factors: [Editable<number>, Editable<number>, Editable<number>] = Array.isArray(scaleSpec)
      ? [scaleSpec[0], scaleSpec[1], scaleSpec[2]]
      : [scaleSpec, scaleSpec, scaleSpec];
    if (factors.some((factor) => {
      const value = currentValue(factor, this.session.paramTable);
      return !Number.isFinite(value) || value <= 0;
    })) {
      throw new KernelError(
        'feature.invalid-args',
        `Scale factors must resolve to positive finite numbers; got ${formatScalarForError(scaleSpec)}.`,
        this.recordId,
        'invalid-args.scale.zero — provide positive finite scale factors; numeric ParamRefs are resolved when the shape is built.',
      );
    }
    const [sx, syOut, szOut] = factors.map((factor) => isParamRef(factor) ? toParam(factor, 'unitless') : factor);

    return this.session.applyVersionedOp(this.recordId, this.version, {
      kind: 'transform', t: { op: 'scale', sx, sy: syOut, sz: szOut },
    });
  }

  reflect(plane: PlaneSpec): Shape {
    rejectUnknownPlaneKeys('reflect', plane, this.recordId);
    if (!isValidPlaneSpec(plane)) {
      throw new KernelError(
        'feature.invalid-args',
        `Reflect plane must be 'xy' | 'xz' | 'yz' or { plane: '<cardinal>', offset?: number }; got ${formatScalarForError(plane)}.`,
        this.recordId,
        "Pass 'xy', 'xz', 'yz', or { plane: '<cardinal>', offset?: number } to .reflect().",
      );
    }
    return this.session.applyVersionedOp(this.recordId, this.version, { kind: 'transform', t: { op: 'reflect', plane } });
  }

  mirror(plane: MirrorPlaneSpec): Shape {
    rejectUnknownPlaneKeys('mirror', plane, this.id);
    if (!isValidMirrorPlaneSpec(plane)) {
      throw new KernelError(
        'feature.invalid-args',
        `Mirror plane must be 'xy' | 'xz' | 'yz', { plane: '<cardinal>', offset?: number }, or { origin: Vec3, normal: non-zero Vec3 }; got ${formatScalarForError(plane)}.`,
        this.id,
        "Pass a cardinal plane, { plane: '<cardinal>', offset?: number }, or { origin: [x, y, z], normal: [nx, ny, nz] } to .mirror(). The vector form requires a finite, non-zero normal.",
      );
    }
    return this.session.mirrorFeature(this, plane);
  }

  patternLinear(opts: { count: number; direction: [number, number, number]; spacing: number }): Shape {
    validateLinearPatternOpts(opts, this.id);
    const pattern: PatternSpec = {
      kind: 'linear',
      count: opts.count,
      direction: opts.direction,
      spacing: opts.spacing,
    };
    return this.session.patternFeature(this, pattern);
  }

  patternGrid(opts: {
    x: { count: number; direction: [number, number, number]; spacing: number };
    y: { count: number; direction: [number, number, number]; spacing: number };
  }): Shape {
    validateGridPatternOpts(opts, this.id);
    validateGridPatternAxis('patternGrid.x', opts.x, this.id);
    validateGridPatternAxis('patternGrid.y', opts.y, this.id);
    const pattern: PatternSpec = {
      kind: 'grid',
      x: opts.x,
      y: opts.y,
    };
    return this.session.patternFeature(this, pattern);
  }

  patternCircular(opts: {
    count: number;
    axis: [number, number, number] | 'X' | 'Y' | 'Z' | '-X' | '-Y' | '-Z';
    angleDeg?: number;
    pivot?: [number, number, number];
  }): Shape {
    // An axis name ('Z', '-X') is the unit vector it names, as in every selector.
    const axisVec = typeof opts?.axis === 'string' ? axisNameToVec(opts.axis) : undefined;
    if (typeof opts?.axis === 'string' && axisVec === undefined) {
      invalidArgs({
        api: 'patternCircular({ axis })',
        path: 'axis',
        got: opts.axis,
        requires: "an axis name 'X' | 'Y' | 'Z' (optionally signed, e.g. '-Z') or a 3-element array [x, y, z]: the rotation axis direction",
        example: "plate.patternCircular({ count: 6, axis: 'Z', pivot: [40, 25, 0] })",
        featureId: this.id,
      });
    }
    const resolved = axisVec === undefined
      ? (opts as { count: number; axis: [number, number, number]; angleDeg?: number; pivot?: [number, number, number] })
      : { ...opts, axis: axisVec };
    const angleDeg = validateCircularPatternOpts(resolved, this.id);
    const pattern: PatternSpec = { kind: 'circular', count: resolved.count, axis: resolved.axis, angleDeg };
    if (resolved.pivot !== undefined) pattern.pivot = resolved.pivot;
    return this.session.patternFeature(this, pattern);
  }

  subtract(...others: Shape[]): Shape {
    return this.session.boolean('difference', this, others);
  }

  union(...others: Shape[]): Shape {
    return this.session.boolean('union', this, others);
  }

  intersect(...others: Shape[]): Shape {
    return this.session.boolean('intersection', this, others);
  }

  /** Keep the overlap and both leftovers. Default `parts` returns a Scene. */
  split(other: Shape, opts: { keep: 'intersection' | 'a_only' | 'b_only' }): Shape;
  split(other: Shape, opts?: { keep?: 'parts' }): Scene;
  split(other: Shape, opts?: { keep?: 'parts' | 'intersection' | 'a_only' | 'b_only' }): Shape | Scene {
    return captureBooleanSplit(this.session, this, other, opts);
  }

  /**
   * Split this solid by the infinite plane `dot(p, normal) = offset`.
   *
   * Returns `[positive, negative]`: the material on the normal side first,
   * then the material on the opposite side. Both halves are ordinary Shapes,
   * so each can be filleted, measured, exported or combined downstream. The
   * normal need not be unit length; a negative offset measures along the
   * origin in the opposite direction. `offset` accepts a numeric param().
   *
   * The cut face is the exact plane. A plane that misses the body makes the
   * half it does not reach fail at lower time with `feature.empty-result`
   * rather than returning a phantom solid.
   */
  splitByPlane(normal: Vec3, offset: Editable<number>): [Shape, Shape] {
    return captureSplitByPlane(this.session, this, normal, offset);
  }

  // Single-radius form (rc.6) + optional continuity opts (Slice C Task 6).
  // `endRadius` tapers the round from `radius` at each edge's low end to
  // `endRadius` at its high end.
  fillet(
    radius: Editable<number>,
    edges?: EdgeSelector,
    opts?: { continuity?: FilletContinuity; endRadius?: Editable<number> },
  ): Shape;
  // Variable-radius form (rc.11).
  fillet(groups: Array<{ edges: EdgeSelector; radius: Editable<number> }>): Shape;
  fillet(
    radiusOrGroups: Editable<number> | Array<{ edges: EdgeSelector; radius: Editable<number> }>,
    edges?: EdgeSelector,
    opts?: { continuity?: FilletContinuity; endRadius?: Editable<number> },
  ): Shape {
    if (typeof radiusOrGroups === 'number' || isParamRef(radiusOrGroups)) {
      assertScalarEdgeValue('fillet', 'radius', radiusOrGroups, this.id);
      let continuity: FilletContinuity | undefined;
      if (opts !== undefined) assertFilletOptions(opts, this.id);
      if (opts !== undefined && opts.continuity !== undefined) {
        if (!isFilletContinuity(opts.continuity)) {
          invalidArgs({
            api: 'fillet(radius, edges, { continuity })',
            path: 'opts.continuity',
            got: opts.continuity,
            showType: typeof opts.continuity !== 'string',
            requires:
              "'G1' (tangent-continuous, the default) or 'G2' (curvature-continuous, a slower but smoother blend)",
            example: "box(40, 30, 10).fillet(2, 'top', { continuity: 'G2' })",
            featureId: this.id,
          });
        }
        continuity = opts.continuity;
      }
      assertFilletEndRadius(opts?.endRadius, this.id);
      return this.session.edgeFeature('fillet', this, 'radius', radiusOrGroups, edges, { continuity, endRadius: opts?.endRadius });
    }
    return this.session.variableEdgeFeature('fillet', this, 'radius', radiusOrGroups);
  }

  // Single-distance form (rc.6); `opts` adds an asymmetric second leg.
  chamfer(
    distance: Editable<number>,
    edges?: EdgeSelector,
    opts?: { distance2?: Editable<number>; angleDeg?: Editable<number>; face?: FaceSelector | string },
  ): Shape;
  // Variable-distance form (rc.11).
  chamfer(groups: Array<{ edges: EdgeSelector; distance: Editable<number> }>): Shape;
  chamfer(
    distanceOrGroups: Editable<number> | Array<{ edges: EdgeSelector; distance: Editable<number> }>,
    edges?: EdgeSelector,
    opts?: { distance2?: Editable<number>; angleDeg?: Editable<number>; face?: FaceSelector | string },
  ): Shape {
    if (typeof distanceOrGroups === 'number' || isParamRef(distanceOrGroups)) {
      assertScalarEdgeValue('chamfer', 'distance', distanceOrGroups, this.id);
      const chamferLegs = opts === undefined ? undefined : validateChamferLegOptions(opts, this.id);
      return this.session.edgeFeature('chamfer', this, 'distance', distanceOrGroups, edges, { chamferLegs });
    }
    return this.session.variableEdgeFeature('chamfer', this, 'distance', distanceOrGroups);
  }

  /**
   * Solidify an open shell returned by `sew([...])` (or `surface.toShape()`).
   *
   * The lowerer runs the same validated offset as `Surface.thicken`: BRepCheck,
   * one-solid and plausible-volume gates, with a reversed-orientation retry.
   * A closed solid input is rejected rather than hollowed.
   */
  thicken(t: Editable<number>): Shape {
    if (!isParamRef(t) && !(typeof t === 'number' && t > 0 && Number.isFinite(t))) {
      invalidArgs({
        api: 'Shape.thicken(t)',
        path: 't',
        got: t,
        showType: typeof t !== 'number',
        requires: 'a positive finite wall thickness in mm, or a ParamRef<number>',
        unit: 'mm',
        example: 'sewn.thicken(3)',
        featureId: this.id,
      });
    }
    return this.session.createShape({
      kind: 'shapeThicken',
      inputs: { base: { kind: 'feature', id: this.id } },
      params: { t: toParam(t, 'mm') },
    });
  }

  /** TPMS lattice infill inside a solid skin (see latticeCapture.ts); the
   *  result is a watertight mesh solid, so call it last. An unknown `opts`,
   *  `opts.grade` or `opts.axis` key throws `feature.invalid-args`. */
  lattice(opts: LatticeOptions): Shape { return captureLattice(this.session, this, opts); }

  /**
   * Round the seam where `cutter` met this body. The seam is selected by
   * proximity to the exact `body ∩ cutter` section, so it does not depend on
   * face/edge labels that a boolean split can invalidate. First slice:
   * constant radius, body-side only. Unknown option keys fail with
   * `feature.invalid-args` instead of silently using the defaults.
   */
  filletIntersection(
    cutter: Shape,
    radius: Editable<number>,
    opts?: {
      sides?: 'body' | 'both';
      toleranceMm?: Editable<number>;
      continuity?: FilletContinuity;
    },
  ): Shape {
    return captureFilletIntersection(this.session, this, cutter, radius, opts);
  }

  /**
   * Hollow the solid to a wall of `thickness`. Name `opts.face` to open one
   * or more faces: `{ face: 'top' }` leaves a tray, and an array such as
   * `{ face: ['top', 'bottom'] }` leaves a sleeve open at both ends. Pass
   * `{ closed: true }` to keep every face and leave a sealed internal cavity.
   * `direction: 'outward'` keeps the body as the cavity and grows the wall
   * outside it (each face offset by `thickness`, sharp edges stay sharp).
   * Any other key (`faces`, `enabled`) throws `feature.invalid-args`.
   */
  shell(
    thickness: Editable<number>,
    opts: {
      face?: FaceSelector | CanonicalFace | string | readonly (FaceSelector | CanonicalFace | string)[];
      closed?: boolean;
      direction?: 'inward' | 'outward';
    },
  ): Shape {
    assertScalarEdgeValue('shell', 'thickness', thickness, this.id);
    const request = resolveShellRequest(opts, this.id);
    if (request.closed) return this.session.edgeFeature('shell', this, 'thickness', thickness);
    const list = request.faces;
    return this.session.edgeFeature('shell', this, 'thickness', thickness, { face: list[0] }, {
      ...(list.length > 1 ? { extraFaces: list.slice(1) } : {}),
      ...(request.outward ? { shellOutward: true } : {}),
    });
  }

  /**
   * Slice E Task 6: taper the selected face(s) for moldability.
   *
   * @param angleDeg  Draft angle in degrees. Must be in (0, 90).
   *                  Positive = taper outward from the pull direction.
   * @param opts.face      Face(s) to draft. Accepts a canonical name
   *                       (`'front'`, `'top'`, …), a face label, a
   *                       `FaceSelector` query, or an array of those to
   *                       taper several faces in one feature. The faces share
   *                       one pull direction and one neutral plane, so the
   *                       result matches tapering them one by one.
   * @param opts.neutralPlane  The planar face where the drafted faces keep
   *                       their original position (the "parting line"), named
   *                       by a canonical face name or a face label. It is
   *                       resolved on the base solid and used exactly there;
   *                       an unknown or non-planar name fails with
   *                       `feature.invalid-args`. Omit it to derive the
   *                       plane at the body extent opposite the pull
   *                       direction. The lowerer passes it to
   *                       `BRepOffsetAPI_DraftAngle`.
   * @param opts.pullDir   Pull (demoulding) direction as a unit [x, y, z]
   *                       vector. Defaults to a direction derived from the
   *                       first selected face at lower time when not supplied.
   *
   * Lowering errors emit `feature.draft.failed` (Task 7).
   */
  draft(
    angleDeg: Editable<number>,
    opts: {
      face:
        | FaceSelector
        | CanonicalFace
        | string
        | readonly (FaceSelector | CanonicalFace | string)[];
      neutralPlane?: CanonicalFace | string;
      pullDir?: [number, number, number];
    },
  ): Shape {
    // Passed whole so capture rejects an unknown key instead of dropping it.
    return this.session.draftFeature(this, angleDeg, opts);
  }

  /**
   * Push or pull faces along their outward normals by `distance` mm. Positive
   * grows the solid. A planar face slides; a full 360° cylindrical face
   * changes radius (a bore narrows, a boss widens). Every wall of a closed
   * loop of planes and partial cylinders (a rounded slot, an obround boss)
   * offsets together as one ring. A partial cylinder outside such a loop,
   * cones and free-form faces are rejected by name.
   */
  offsetFaces(faces: FaceEditInput, distance: Editable<number>): Shape {
    return captureOffsetFaces(this.session, this, faces, distance);
  }

  /**
   * Move planar faces by `by`. The vector must be parallel to each face's
   * outward normal; a sideways move is rejected by name.
   */
  moveFaces(faces: FaceEditInput, by: EditableVec3): Shape {
    return captureMoveFaces(this.session, this, faces, by);
  }



  /**
   * W2.2: Add a sheet-metal bend along a linear edge. The Shape must trace
   * its lineage to a `sheetMetal(...)` record (validated at lowering time;
   * non-sheet-metal callers see `feature.invalid-args`).
   *
   * @param edgeRef the bend line in FLAT-BLANK coordinates: `{ atX: x }`
   *               (line x = const, runs along Y) or `{ atY: y }`; every bend
   *               of a chain uses blank coordinates, even after earlier folds.
   * @param angle  fold angle in degrees. Positive = fold toward the sheet's
   *               +normal; negative = fold the other way.
   * @param radius inner bend radius in mm. Recommended `radius >= 0.5 * thickness`.
   *
   * The shorter side of the blank across the line folds (ties: the +X / +Y
   * side), so a web with a bend near each end keeps the web in place. The
   * bend zone is the strip of width BA centred on the line; it becomes the
   * arc and the flange keeps its holes and cutouts. Holes made on the flat
   * blank before `.bend()` are carried into the folded flange.
   *
   * Bend-allowance math (K-factor):
   *   `BA = (pi * |angle| / 180) * (kFactor * thickness + radius)`
   *
   * Slice-1 lowering limits:
   *   - the line must be `{ atX }` / `{ atY }` (else `feature.bend.edge-not-linear`)
   *   - bend zones of parallel lines may not overlap (`feature.invalid-args`)
   *   - crossing `{ atX }` / `{ atY }` lines need corner relief in the blank
   *     outline (else `feature.sheetMetal.crossing-bends`)
   *   - the folded result must be one closed solid with conserved volume
   *     (else `feature.sheetMetal.fold-invalid`, e.g. lips folding into
   *     each other).
   */
  bend(
    edgeRef: EdgeSelector | { face: FaceSelector | CanonicalFace | string } | CanonicalFace | string,
    angle: Editable<number>,
    radius: Editable<number>,
  ): Shape {
    const angleParam = toParam(angle, 'deg');
    const radiusParam = toParam(radius, 'mm');
    // Capture-time validation reads the live table; a symbolic param() is still 0 there.
    const table = this.session.paramTable;
    validateBendArgs(paramValue(angleParam, table), paramValue(radiusParam, table), this.id);
    // Reuse edgeFeature's selector-handling so .bend(...) accepts the same
    // shape as .fillet(...) / .shell(...). We piggyback on edgeFeature by
    // calling it with kind: 'sheetMetalBend' wedged into the same pipeline
    // via session.createShape directly (edgeFeature's kind union doesn't
    // include 'sheetMetalBend', so we replicate its body here).
    return this.session.bendFeature(this, angleParam, radiusParam, edgeRef as EdgeSelector | { face: FaceSelector | CanonicalFace | string });
  }

  /**
   * Form an embossed stiffening bead along `[from -> to]` in flat-blank XY
   * coordinates. Must trace its lineage to `sheetMetal(...)`.
   */
  bead(opts: SheetMetalBeadOpts): Shape { return this.session.beadFeature(this, opts); }

  /**
   * W2.2: Return the unfolded 2D flat-pattern of this bent sheet-metal Shape
   * as a `Region`, for any number of bends. Derived view;
   * adds no FeatureRecord. Requires the shape to have been lowered at least
   * once (the bendRecord metadata is populated by the sheetMetalBend lowerer).
   */
  flattenPattern(): Region {
    // Implementation imported lazily to avoid circular import (proxy.ts is
    // imported by captureSession.ts which is imported by everything).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../kernel/backends/occt/flattenPattern') as typeof import('../../kernel/backends/occt/flattenPattern');
    return mod.flattenPattern(this.session.resolvedRecords(), this.id);
  }

  /**
   * Drill a single hole through this Shape. `u`, `v` are mm offsets from
   * the centre of the entry face's outer boundary, NOT world coordinates.
   * Earlier holes in the face do not move this origin. Axes:
   *   top / bottom: u = +X, v = +Y
   *   front / back: u = +X, v = +Z
   *   left / right: u = +Y, v = +Z
   * Face names and axes follow the part through `.rotate()`.
   * Example: a plate spans Z 5..60, so the `front` centre is Z 32.5; a hole
   * at world Z 45.5 is `v: 45.5 - 32.5`.
   * A bore centre off the face, a zero depth, or a bore that leaves material
   * on its axis fails the feature with `feature.hole.cut-missing`.
   * Use `depth: 'through'` to clip at the back face.
   * Use `upToFace` instead of `depth` to end the complete bore on the plane
   * of a selected planar body face. The plane may be inclined; a target that
   * is non-planar, parallel to the bore axis, or not ahead of the entry face
   * is rejected with `feature.invalid-args`.
   * On ANY face (a cylinder side for a set screw or cross pin, a cone, a
   * fillet) place the hole by world point instead of `u`/`v`:
   * `at: [x, y, z]` (projected onto the face) or, on a cylindrical face,
   * `at: { angleDeg, z }`; the bore follows the inward face normal there
   * unless `axis: [dx, dy, dz]` (into the body) is given, and `'through'`
   * stops at the first exit along the axis (e.g. into a shaft bore).
   * With a FaceQuery that matches several faces the one nearest `at` is used:
   *   collar.hole({ ofSurfaceType: 'CYLINDER' }, { at: { angleDeg: 0, z: 5 },
   *     diameter: 4, depth: 'through', thread: { pitch: 0.7 } })
   * Optional `counterbore` (wider shoulder) or `countersink` (cone) — the
   * two are mutually exclusive on a single hole.
   *
   * Created face refs (resolvable downstream as `{ face: '<name>' }`):
   *   `wall` (always), `floor` (blind or upToFace pocket),
   *   `wall-back` (through or upToFace to an exit face),
   *   `counterbore-wall` / `counterbore-floor` (with cb),
   *   `countersink-cone` (with csk).
   * Rim edge refs: `entry-rim`, `exit-rim` (through), `floor-rim` (blind).
   */
  hole(face: FaceSelector | CanonicalFace | string, opts: HoleCallOpts, carriedSpec: string | undefined = undefined): Shape {
    return captureHole(this.session, this.id, face, opts, carriedSpec);
  }

  /**
   * ISO metric tapped hole by designation: `spec: 'M6'` (coarse pitch) or
   * `'M6x0.75'`. Same face / (u, v) frame and created refs as `.hole()` — it
   * IS `hole(face, { diameter: D, thread: { pitch } })`. Default cosmetic:
   * drills the ISO minor diameter and records the thread for drawings;
   * `modeled: true` cuts the real 60° internal thread (mates a `threadedRod`
   * in phase when the entry face sits at a whole number of pitches).
   */
  threadedHole(face: FaceSelector | CanonicalFace | string, opts: ThreadedHoleOpts): Shape {
    return captureThreadedHole(this.session, this.id, face, opts);
  }

  /**
   * Drill N holes in a single feature record. Positions use the same
   * (u, v) frame as `.hole()`, and every bore is checked the same way.
   * All holes share diameter and optional counterbore/countersink. Use either
   * `depth` or `upToFace` for the common end condition. Use `.hole()` chained
   * calls if you need mixed specs.
   *
   * The bare `'wall'` selector on the result resolves to *all* bore walls
   * collectively — `.fillet(0.2, { face: 'wall' })` rounds every lip in one
   * call. Indexed access (e.g. `holes[0].wall`) is slice-2.
   */
  holes(face: FaceSelector | CanonicalFace | string, opts: HolesCallOpts): Shape {
    return captureHoles(this.session, this.id, face, opts);
  }

  /**
   * Sketch-driven subtractive extrude. Useful for irregular shapes hole()
   * can't express (slots, D-shapes, keyhole pockets). Profile (x, y) are
   * mm from the centre of the face's outer boundary (same origin as
   * `.hole()`; x runs along hole u). On top, front and right, y runs along
   * hole v; on bottom, back and left it runs the opposite way. Direction
   * is always *into* the body.
   *
   * Pass a closed `Sketch` or a bare `PathBuilder` (auto-closed). Created
   * face refs: `wall` (always), `floor` (blind), `wall-back` (through).
   * `upToFace` ends the cut on a planar face of the body instead of a depth.
   * An unknown `opts` key (`enable`, `mode`, `upTo`) throws
   * `feature.invalid-args`.
   */
  cutout(profile: import('./sketch').PathBuilder | import('./sketch').Sketch, opts: EditableCutoutOpts): Shape {
    return captureCutout(this.session, this.id, profile, opts);
  }

  /**
   * Sketch-driven additive extrude — the counterpart of `.cutout()`. The
   * closed profile starts on `face` and grows outward along that face's
   * normal, then fuses into the body as one solid. Useful for bosses, pads,
   * lugs and keyed plates whose outline hole() cannot express.
   *
   * Profile (x, y) use the same face frame as `.cutout()` / `.hole()`: mm
   * from the centre of the face's outer boundary, with x along hole u. On
   * top, front and right, profile y runs along hole v; on bottom, back and
   * left it runs the opposite way.
   *
   * End the pad with `depth` (a positive height in mm) or `upToFace` (a
   * planar body face ahead of the entry face). The result must add material
   * and stay one connected solid; a pad parked over a void or a target face
   * at or behind the entry face fails instead of returning a disconnected
   * body.
   *
   * The profile may mix lines, arcs, `spline`, `smoothSpline`, `ellipse` /
   * `ellipseArc`, `hermiteG2` and `nurbsSegment` segments. An unknown `opts`
   * key throws `feature.invalid-args`.
   */
  pad(profile: import('./sketch').PathBuilder | import('./sketch').Sketch, opts: EditablePadOpts): Shape {
    return capturePad(this.session, this.id, profile, opts);
  }

  /**
   * W3: Raise or recess text on a target face. `depth > 0` fuses (emboss out),
   * `depth < 0` cuts (engrave in). UV anchors are face-local [0, 1] (0=umin,
   * 1=umax). Returns a new Shape with the same lineage plus the new geometry.
   *
   * Pipeline at lower time: replicad `drawText(...) → drawing.sketchOnFace(face,
   * scaleMode) → sketch.extrude(|depth|) → parent.fuse|.cut`.
   */
  embossText(opts: {
    textContent: string;
    fontFamily?: string;
    size: Editable<number>;
    depth: Editable<number>;
    align?: 'left' | 'center' | 'right';
    anchorU?: Editable<number>;
    anchorV?: Editable<number>;
    rotation?: Editable<number>;
    scaleMode?: 'original' | 'native' | 'bounds';
    face: FaceSelector | CanonicalFace | string;
  }): Shape {
    assertEmbossTextOptions(opts, this.id);
    const id = this.session.addEmbossText(this.id, {
      textContent: opts.textContent,
      ...(opts.fontFamily !== undefined ? { fontFamily: opts.fontFamily } : {}),
      size: opts.size,
      depth: opts.depth,
      align: opts.align,
      anchorU: opts.anchorU,
      anchorV: opts.anchorV,
      rotation: opts.rotation,
      scaleMode: opts.scaleMode,
      face: typeof opts.face === 'string' ? { face: opts.face } : opts.face,
    });
    return new Shape(id, this.session);
  }

  /** Wrap a closed 2D curve onto a 3D face, returning a face-bound Sketch. */
  projectCurve(opts: ProjectCurveClosedOptions): Sketch;
  /** Project an open 2D path from an explicit world-space source plane along
   * `direction` onto one selected face. Await the result; every resulting
   * projected edge is returned as a Curve3D. */
  projectCurve(opts: ProjectCurveOpenOptions): Promise<Curve3D[]>;
  projectCurve(opts: ProjectCurveClosedOptions | ProjectCurveOpenOptions): Sketch | Promise<Curve3D[]> {
    assertProjectCurveOptions(opts, this.id);
    if (opts.asEdge === true) {
      return projectOpenCurveOf(this, this.session, {
        source: opts.source,
        face: opts.face,
        sourcePlane: opts.sourcePlane,
        direction: opts.direction,
      });
    }
    const id = this.session.addProjectCurve(this.id, {
      source: opts.source,
      face: typeof opts.face === 'string' ? { face: opts.face } : opts.face,
      scaleMode: opts.scaleMode,
      asEdge: false,
    });
    return this.session.sketchFromId(id);
  }

  /**
   * Derive a reusable 2D `Sketch` from an exact planar cross-section of this
   * solid. Use it to take an imported STEP or a boolean result back to 2D so
   * you can extrude a matching gasket, offset the section, or dimension it.
   *
   * The section is computed with OCCT `BRepAlgoAPI_Section` against a large
   * face on the chosen plane; resulting wires are chained into closed loops
   * and placed in the plane's local 2D frame (u, v). Circular section curves
   * are emitted as exact `bulgeArc` commands, so a sectioned hole keeps its
   * true radius; only splines/ellipses are chord-flattened.
   *
   * Multi-loop sections (a boss with a through-hole, a hollow tube) come back
   * as ONE sketch whose first loop is the outer boundary and whose remaining
   * loops are holes — a single `.extrude(d)` then yields the solid section.
   *
   * `plane`:
   * - `'xy' | 'xz' | 'yz'` — the cardinal plane through the origin.
   * - `{ plane, offset }` — a cardinal plane shifted along its normal.
   * - `{ origin, normal }` — any plane; the 2D frame's X axis is picked from
   *   world +X (or +Y when the normal is nearly along X).
   *
   * Async: lowers the Shape to OCCT at capture time. Emits
   * `feature.section.plane-misses-body` (recorded on the sketch metadata) when
   * the plane does not intersect the body.
   */
  sectionSketch(
    plane:
      | 'xy' | 'xz' | 'yz'
      | { plane: 'xy' | 'xz' | 'yz'; offset?: number }
      | { origin: [number, number, number]; normal: [number, number, number] },
    opts: { curveTolerance?: number } = {},
  ): Promise<import('./sketch').Sketch> {
    return sectionSketchOf(this, this.session, plane, opts);
  }

  /**
   * Derive a `Sketch` from the boundary of a planar face of this solid: the
   * outer wire plus any inner (hole) wires, placed in the face's own 2D frame.
   *
   * `face` takes the same selector as `.shell()` / `.hole()`: a canonical
   * name (`'top'`), a label, a `FaceQuery` (`{ atZ: 5 }`), or an
   * `@kc[owner/face/name]` ref. Non-planar faces are refused with
   * `feature.face-sketch.non-planar`.
   *
   * The result round-trips: `faceSketch(face).extrude(t)` re-creates a prism
   * of the same cross-section (and, when the face is a solid boundary, the
   * same volume as the solid's slab).
   *
   * Async: lowers the Shape and resolves the face at capture time.
   */
  faceSketch(
    face: FaceSelector | CanonicalFace | string,
    opts: { curveTolerance?: number } = {},
  ): Promise<import('./sketch').Sketch> {
    return faceSketchOf(this, this.session, face, opts);
  }

  /**
   * Derive a closed `Sketch` outline from this solid's orthographic silhouette
   * viewed along `direction` (OCCT HLR). Use it for blanking outlines, laser
   * or waterjet nesting, and 2D projection of an imported body.
   *
   * `direction` is the view vector: `[0,0,1]` is the top view, `[1,0,0]` the
   * right view. A cylinder viewed along its axis silhouettes as a circle;
   * viewed across its axis it silhouettes as a rectangle.
   *
   * The outline is recentered so its 2D bounding-box centre is the frame
   * origin. Straight silhouette edges are exact; curved contours are OCCT
   * HLR's deterministic discretization (HLR emits 2D polylines).
   *
   * Async: lowers the Shape at capture time.
   */
  silhouette(
    direction: [number, number, number] = [0, 0, 1],
    opts: { curveTolerance?: number } = {},
  ): Promise<import('./sketch').Sketch> {
    return silhouetteOf(this, this.session, direction, opts);
  }

  /**
   * Axis-aligned bounding box of this Shape in its CURRENT world frame —
   * i.e. AFTER every transform appended so far (translate / rotate / scale)
   * is applied. Lowers the Shape (via `.lower()`, cached) and reads the OCCT
   * backend's AABB, then folds in the derived `size` and `center`.
   *
   * This is the query an agent needs to place a fetched catalog part. A
   * `lib.fetchPart(ref)` STEP arrives at its own arbitrary native origin;
   * call `await part.boundingBox()` to learn where it actually sits before
   * translating it, or use `.recenter()` / `.seatOnFloor()` which do the
   * arithmetic for you.
   *
   * @param opts.exact  Fold the tessellation vertex AABB (tight on curved
   *                    B-spline faces) instead of OCCT's gap-corrected
   *                    `Bnd_Box` (slightly padded on curves). Default false.
   * @returns `{ min, max, size, center }`, all in mm, all `[x, y, z]`.
   */
  async boundingBox(
    opts?: { exact?: boolean },
  ): Promise<{
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
    center: [number, number, number];
  }> {
    assertPlacementOptions('boundingBox', ['exact'], 'await part.boundingBox({ exact: true })', opts, this.id);
    const backend = await this.lower();
    const { min, max } = backend.boundingBox(opts);
    const size: [number, number, number] = [
      max[0] - min[0],
      max[1] - min[1],
      max[2] - min[2],
    ];
    const center: [number, number, number] = [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2,
      (min[2] + max[2]) / 2,
    ];
    return {
      min: [min[0], min[1], min[2]],
      max: [max[0], max[1], max[2]],
      size,
      center,
    };
  }

  /**
   * Translate this Shape so its bounding-box center lands on the world
   * origin. The single most useful normalizer for a freshly-fetched catalog
   * part — a STEP body authored at an arbitrary native offset becomes
   * origin-centered, so a subsequent `.translate(x, y, z)` places its CENTER
   * exactly at `(x, y, z)` instead of nudging it from wherever the STEP file
   * happened to put it.
   *
   * Async (must lower to read the current bbox) and appends a single
   * `translate` transform, so it composes with prior transforms and returns
   * the same Shape for continued chaining:
   *
   *   const part = (await lib.fetchPart('sg90-servo'));
   *   (await part.recenter()).translate(20, 0, 0);  // center now at (20,0,0)
   *
   * @param opts.x/y/z  Recenter only the named axes (default: all three).
   *                    e.g. `recenter({ z: false })` centers x/y, leaves z.
   */
  async recenter(opts?: { x?: boolean; y?: boolean; z?: boolean }): Promise<Shape> {
    assertPlacementOptions('recenter', ['x', 'y', 'z'], 'await part.recenter({ z: false })', opts, this.id);
    const { center } = await this.boundingBox();
    const dx = (opts?.x ?? true) ? -center[0] : 0;
    const dy = (opts?.y ?? true) ? -center[1] : 0;
    const dz = (opts?.z ?? true) ? -center[2] : 0;
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      return this.translate(dx, dy, dz);
    }
    return this;
  }

  /**
   * Translate this Shape so it sits ON the z = 0 floor (bbox `min.z` → 0),
   * centered in x and y over the origin. Use for parts that must rest on a
   * build plate / table / PCB plane in their natural upright pose. Pass
   * `{ center: false }` to seat on the floor WITHOUT moving x/y (keep the
   * part's existing footprint position, only drop it onto z = 0).
   *
   * Async + appends one `translate`, same composition/chaining contract as
   * `.recenter()`.
   */
  async seatOnFloor(opts?: { center?: boolean }): Promise<Shape> {
    assertPlacementOptions('seatOnFloor', ['center'], 'await part.seatOnFloor({ center: false })', opts, this.id);
    const { min, center } = await this.boundingBox();
    const recenterXy = opts?.center ?? true;
    const dx = recenterXy ? -center[0] : 0;
    const dy = recenterXy ? -center[1] : 0;
    const dz = -min[2];
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      return this.translate(dx, dy, dz);
    }
    return this;
  }

  /** Live feature records and param table. Mate topology reads these so a
   *  param edit re-resolves `hole-axis` against the current hole. */
  resolutionInputs(): {
    records: ReturnType<CaptureSession['getRecords']>;
    paramTable: CaptureSession['paramTable'];
  } {
    return {
      records: this.session.getRecords(),
      paramTable: this.session.paramTable,
    };
  }

  /**
   * Lower this Shape eagerly — runs recompute against the records up to and
   * including this Shape, returns the resulting OcctBackend so script-runtime
   * helpers like `selectEdges` can introspect the lowered geometry.
   *
   * Most agents won't call this directly. It's invoked implicitly when an
   * agent calls `selectEdges(myShape, ...)` from a `.kcad.ts` script.
   */
  async lower(): Promise<import('../../kernel/backends/occt/occtBackend').OcctBackend> {
    const records = this.session.getRecords();
    // Cache invalidates on record-count growth, a transform appended to THIS
    // shape (`appendTransform` mutates `record.transforms` in place, so
    // `records.length` does not change), or a param-table change. A param
    // edit republishes `lastFullLower`; that solid wins over this cache so a
    // topology connector re-resolves on the new face.
    const ownRecord = records.find(r => r.id === this.id);
    const transformCount = ownRecord?.transforms.length ?? 0;
    const inputsKey = this.session.lowerInputsKey();
    const cacheFresh = this._loweredAtRecordCount === records.length
      && this._loweredAtTransformCount === transformCount
      && this._loweredAtInputsKey === inputsKey;
    const { OcctBackend, initOcct } = await import('../../kernel/backends/occt/occtBackend');
    // The session's last full lower is param-keyed. A param edit republishes
    // it (`params.update`) with the new solids; prefer that over this Shape's
    // private cache, which was filled on the previous lower.
    const reused = this.session.reusableLoweredShape(this.id);
    if (isMeshBackend(reused)) {
      this._loweredMeshBackend = reused;
      this._loweredAtRecordCount = records.length;
      this._loweredAtTransformCount = transformCount;
      this._loweredAtInputsKey = inputsKey;
      throw new Error('Display mesh bodies do not expose BRep topology; solid operations are unavailable.');
    }
    if (reused instanceof OcctBackend) {
      this._loweredBackend = reused;
      this._loweredAtRecordCount = records.length;
      this._loweredAtTransformCount = transformCount;
      this._loweredAtInputsKey = inputsKey;
      return reused;
    }
    if (this._loweredMeshBackend && cacheFresh) {
      throw new Error('Display mesh bodies do not expose BRep topology; solid operations are unavailable.');
    }
    if (this._loweredBackend && cacheFresh) {
      return this._loweredBackend;
    }
    const { RecomputeEngine } = await import('../compute/recomputeEngine');
    const { createOcctLowerer } = await import('../backends/occt/occtLowerer');
    if (!this.session.importedGeometry.has(this.id)) await initOcct();
    const engine = new RecomputeEngine(createOcctLowerer(this.session));
    const track = trackFullLower(this.session, (warning) => this.session.warnings.push(warning));
    const r = await engine.run(
      records as readonly import('../../shared/intent/featureRecord').FeatureRecord[],
      {
        paramTable: this.session.paramTable,
        warningSink: track.warningSink,
        warningPhase: 'build',
        gatedFeatureNames: this.session.gatedFeatureNames,
      },
    );
    // Slice-3: populate per-record cache so `session.params.update` can
    // reuse earlier records' lowered output. Only stores successful records;
    // failed records are absent from `r.shapes` so we don't pollute the cache.
    for (const [id, sh] of r.shapes) {
      this.session.cachedShapes.set(id, sh);
    }
    track.publish(r);
    const shape = r.shapes.get(this.id);
    if (!shape) {
      throw new Error(`Shape.lower(): shape '${this.id}' not lowered (check upstream diagnostics).`);
    }
    if (!(shape instanceof OcctBackend)) throw new Error('Shape.lower(): display mesh body has no BRep backend; solid operations are unavailable.');
    this._loweredBackend = shape;
    this._loweredAtRecordCount = records.length;
    this._loweredAtTransformCount = transformCount;
    this._loweredAtInputsKey = inputsKey;
    return shape;
  }
}
