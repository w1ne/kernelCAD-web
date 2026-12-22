// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/modeling/parts/fromMeshFormats.ts
//
// Host-side loaders for BREP and mesh import formats.
//
// Same shape as `fromSTEP.ts` and deliberately so: read the file on the host
// at capture time, produce an `OcctBackend`, park it on
// `session.importedGeometry` keyed by feature id, and let the lowerer hand it
// straight back. The geometry never travels through `FeatureRecord.metadata`
// because OCCT shapes carry circular references that trip the ParamRef
// metadata walker.
//
// These loaders share one module because everything except the decode step — arg
// validation, script-relative path resolution, file read, KernelError
// shaping — is identical. `fromSTEP` predates this and keeps its own file.

import { readFile } from 'node:fs/promises';
import { resolveScriptRelativePath } from '../../shared/runtime/scriptRelativePath';
import { OcctBackend, initOcct } from '../../kernel/backends/occt/occtBackend';
import { BrepParseError } from '../../kernel/backends/occt/importBrep';
import { importBrepCached } from './brepParseCache';
import { importStlBytes, StlParseError } from '../../kernel/backends/occt/importStl';
import { import3mfBytes, ThreeMfImportError, type Import3mfOptions } from '../../kernel/backends/occt/import3mf';
import { importObjBytes, ObjImportError, type ImportObjOptions } from '../../kernel/backends/occt/importObj';
import { importPlyBytes, PlyImportError, type ImportPlyOptions } from '../../kernel/backends/occt/importPly';
import { importIgesBytes, IgesImportError, type ImportIgesOptions } from '../../kernel/backends/occt/importIges';
import { Shape } from '../capture/proxy';
import { MeshBackend, decodeStlMesh } from '../../kernel/backends/meshBackend';
import { decodeGlbMesh, type DecodeGlbMeshOptions } from '../../kernel/backends/glbMesh';
import { KernelError } from '../../shared/intent/kernelError';
import { invalidArgs } from '../../shared/intent/invalidArgs';
import type { FromSTEPContext } from './fromSTEP';

const DISPLAY_STL_MAX_MIB = 80;
const DISPLAY_STL_MAX_BYTES = DISPLAY_STL_MAX_MIB * 1024 * 1024;

/** Shared context shape with `lib.fromSTEP`. */
export type FromFileContext = FromSTEPContext;

function requirePath(path: string, fn: 'fromBREP' | 'fromSTL' | 'from3MF' | 'fromOBJ' | 'fromPLY' | 'fromIGES' | 'meshFromSTL' | 'meshFromGLB', ext: string): void {
  if (typeof path !== 'string' || path.length === 0) {
    throw new KernelError(
      'feature.invalid-args',
      `lib.${fn}(path): path must be a non-empty string.`,
      undefined,
      `invalid-args.lib.${fn} — pass a relative or absolute path to a ${ext} file (e.g. lib.${fn}('parts/widget${ext}')).`,
    );
  }
}

async function readOrThrow(
  absPath: string,
  path: string,
  fn: 'fromBREP' | 'fromSTL' | 'from3MF' | 'fromOBJ' | 'fromPLY' | 'fromIGES' | 'meshFromSTL' | 'meshFromGLB',
): Promise<Buffer> {
  try {
    return await readFile(absPath);
  } catch {
    throw new KernelError(
      'feature.invalid-args',
      `lib.${fn}: cannot read file at ${absPath}.`,
      undefined,
      `invalid-args.lib.${fn}.path — verify the path '${path}' resolves under the script's directory; absolute paths are also accepted.`,
    );
  }
}

const DATA_URI = /^data:([^,;]*)((?:;[^,;]*)*),(.*)$/s;
const BASE64_BODY = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Bytes of an STL given as a file path or as an inline `data:` URI.
 * `mesh_to_features` returns a self-contained assembly script whose
 * mesh-fallback parts are `data:model/stl;base64,...` literals; the hosted
 * server stages such literals itself, and this lets the local runtime read
 * the same script. Only base64 URIs are accepted; the media type is not
 * checked, the bytes still have to parse as STL. `label` replaces the
 * absolute path in messages and metadata, so a multi-megabyte URI is never
 * echoed back.
 */
async function readStlSource(
  ctx: FromFileContext,
  path: string,
  fn: 'fromSTL' | 'meshFromSTL',
): Promise<{ buf: Buffer; label: string }> {
  if (!path.startsWith('data:')) {
    const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
    return { buf: await readOrThrow(absPath, path, fn), label: absPath };
  }
  const uri = DATA_URI.exec(path);
  const body = uri?.[3].replace(/\s+/g, '') ?? '';
  const base64 = uri !== null && uri[2].split(';').includes('base64') && body.length % 4 === 0 && BASE64_BODY.test(body);
  if (uri === null || !base64) {
    invalidArgs({
      api: `lib.${fn}(path)`,
      path: 'path',
      gotText: `${path.slice(0, 40)}${path.length > 40 ? '…' : ''}`,
      requires: 'a file path, or a base64 data: URI (data:model/stl;base64,<bytes>)',
      example: `lib.${fn}('data:model/stl;base64,...')`,
      hintSlug: `invalid-args.lib.${fn}.data-uri`,
    });
  }
  const buf = Buffer.from(body, 'base64');
  return { buf, label: `data:${uri[1] || 'application/octet-stream'};base64 (${buf.byteLength} bytes)` };
}

/**
 * `lib.fromBREP(path)` — import an OCCT native BREP file as a Shape.
 *
 * BREP is OCCT's own serialization: exact analytic surfaces and full
 * topology, no schema translation and no tessellation. The result is a real
 * B-rep body, indistinguishable from one built by `box()` or imported from
 * STEP, so every downstream operation (fillet, chamfer, shell, boolean, face
 * queries) is valid on it.
 */
export async function fromBREP(ctx: FromFileContext, path: string): Promise<Shape> {
  requirePath(path, 'fromBREP', '.brep');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'fromBREP');

  await initOcct();
  let backend: OcctBackend;
  try {
    backend = importBrepCached(buf);
  } catch (e) {
    if (e instanceof BrepParseError && e.reason === 'no-solid') {
      throw new KernelError(
        'feature.kernel-failed',
        `lib.fromBREP: ${absPath} did not contain a 3D body.`,
        undefined,
        'kernel-failed.lib.fromBREP.no-solid — the BREP file must hold a solid, shell, or compound, not a bare wire/face/vertex.',
      );
    }
    const msg = e instanceof Error ? e.message : String(e);
    throw new KernelError(
      'feature.kernel-failed',
      `lib.fromBREP: OCCT failed to parse BREP at ${absPath}: ${msg}`,
      undefined,
      'kernel-failed.lib.fromBREP.parse — file is not a valid OCCT BREP document (it may be truncated, or written by an incompatible OCCT topology version).',
    );
  }

  const shape = ctx.session.createShape({
    kind: 'importedBrep',
    params: {},
    inputs: {},
    metadata: { sourcePath: absPath },
  });
  ctx.session.importedGeometry.set(shape.id, backend);
  return shape;
}

/** Options for `lib.fromSTL`. */
export interface FromSTLOptions {
  /**
   * Vertex-merge tolerance in mm used to sew the triangle soup back into
   * topology. Default 1e-6. Raise it for third-party meshes whose shared
   * vertices are not bit-identical (see importStl.ts).
   */
  tolerance?: number;
  /**
   * Accept an open (non-watertight) mesh instead of failing.
   *
   * Default false: an STL that does not close into a valid solid is refused,
   * because the alternative — silently handing back an open shell whose
   * `volume()` is meaningless and whose booleans are undefined — is exactly
   * the kind of quiet wrongness that shows up three steps later as a bad
   * mass property or an empty boolean. Pass true when you genuinely want the
   * shell (inspection, repair, visualization).
   */
  allowOpen?: boolean;
  /** Raise the triangle-count budget. See DEFAULT_MAX_TRIANGLES. */
  maxTriangles?: number;
}

/** Options for `lib.from3MF`. */
export type From3MFOptions = Import3mfOptions;

/**
 * `lib.from3MF(path, opts?)` — import core 3MF mesh objects as validated
 * faceted B-rep solids. Nested `<components>` references are resolved, their
 * transforms and build-item transforms are applied, and each mesh instance is
 * preserved as a separate solid. Declared units are converted to mm. The
 * resulting faces are planar triangles; analytic CAD surfaces and feature
 * history are not present. Production-extension (`p:path`) components that
 * live in other model parts of the package are resolved.
 *
 * Other required extensions, non-mesh object resources, and open or
 * non-manifold meshes are refused so geometry is never silently omitted or
 * reinterpreted. A mesh object may contain multiple outward-facing shells
 * only when their axis-aligned bounds are pairwise disjoint; touching,
 * overlapping, nested, inward-facing, or zero-volume shells are refused.
 * Every imported mesh instance must become a BRepCheck-valid solid.
 */
export async function from3MF(
  ctx: FromFileContext,
  path: string,
  opts: From3MFOptions = {},
): Promise<Shape> {
  requirePath(path, 'from3MF', '.3mf');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'from3MF');
  await initOcct();

  let result: ReturnType<typeof import3mfBytes>;
  try {
    result = import3mfBytes(buf, opts);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    const hint = e instanceof ThreeMfImportError && /import budget/.test(e.message)
      ? 'kernel-failed.lib.from3MF.too-many-triangles — decimate the mesh or pass { maxTriangles } to permit a slower import.'
      : 'kernel-failed.lib.from3MF — provide a valid core 3MF file with closed, consistently oriented mesh objects; required extensions, non-mesh resources, open meshes and non-manifold meshes are not supported. Multi-shell objects require outward-facing shells with pairwise disjoint bounds.';
    throw new KernelError(
      'feature.kernel-failed',
      `lib.from3MF: could not import ${absPath}: ${detail}`,
      undefined,
      hint,
    );
  }

  const shape = ctx.session.createShape({
    kind: 'importedStl',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath,
      sourceFormat: '3mf',
      geometryKind: 'mesh',
      triangleCount: result.triangleCount,
      isSolid: result.isSolid,
      unit: result.unit,
    },
  });
  ctx.session.importedGeometry.set(shape.id, result.backend);
  return shape;
}

/** Options for `lib.fromOBJ`. */
export type FromOBJOptions = ImportObjOptions;
/** Options for `lib.fromPLY`. */
export type FromPLYOptions = ImportPlyOptions;
/** Options for `lib.fromIGES`. */
export type FromIGESOptions = ImportIgesOptions;

/**
 * `lib.fromIGES(path, opts?)` — translate an IGES model to a validated
 * faceted B-rep solid. OCCT tessellates the source, then KernelCAD sews the
 * triangles into topology and rejects open, non-manifold and inward-facing
 * geometry. Coordinates are converted to millimetres. Analytic source
 * surfaces, names, feature history and assembly relations are not retained;
 * use `fromSTEP` or `fromBREP` when those matter. `linearDeflectionMm` and
 * `angularDeflectionRad` control tessellation; `maxTriangles` is checked
 * after OCCT produces the mesh and bounds B-rep sewing work.
 */
export async function fromIGES(
  ctx: FromFileContext,
  path: string,
  opts: FromIGESOptions = {},
): Promise<Shape> {
  requirePath(path, 'fromIGES', '.igs');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'fromIGES');
  await initOcct();

  let result: Awaited<ReturnType<typeof importIgesBytes>>;
  try {
    result = await importIgesBytes(buf, opts);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const reason = error instanceof IgesImportError ? error.reason : 'kernel';
    if (reason === 'invalid-options') {
      const invalidOption = error instanceof IgesImportError ? error : undefined;
      const option = invalidOption?.option;
      invalidArgs({
        api: 'lib.fromIGES(path, opts?)',
        path: option === undefined ? 'opts' : `opts.${option}`,
        got: invalidOption?.received ?? opts,
        showType: true,
        requires: invalidOption?.requires ?? `valid import options (${detail})`,
        example: option === undefined
          ? "lib.fromIGES('parts/widget.igs', { tolerance: 0.000001 })"
          : `lib.fromIGES('parts/widget.igs', { ${option}: 1 })`,
        hintSlug: 'invalid-args.lib.fromIGES.options',
      });
    }
    const hint = {
      parse: 'kernel-failed.lib.fromIGES.parse — provide a valid IGES file containing supported 3D geometry; open curves and unsupported entities cannot form a solid.',
      'too-many-triangles': 'kernel-failed.lib.fromIGES.too-many-triangles — increase maxTriangles or use a coarser linearDeflectionMm to reduce B-rep sewing work.',
      'not-solid': 'kernel-failed.lib.fromIGES.not-solid — export a closed, consistently oriented solid; use STEP/BREP when exact analytic surfaces are needed.',
      kernel: 'kernel-failed.lib.fromIGES.kernel — OCCT could not build a valid faceted B-rep from the translated triangles; retry with a coarser tessellation or use STEP/BREP.',
    }[reason];
    throw new KernelError('feature.kernel-failed', `lib.fromIGES: could not import ${absPath}: ${detail}`, undefined, hint);
  }

  const shape = ctx.session.createShape({
    kind: 'importedStl',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath,
      sourceFormat: 'iges',
      geometryKind: 'mesh',
      triangleCount: result.triangleCount,
      faceCount: result.faceCount,
      isSolid: result.isSolid,
      linearDeflectionMm: result.linearDeflectionMm,
      angularDeflectionRad: result.angularDeflectionRad,
    },
  });
  ctx.session.importedGeometry.set(shape.id, result.backend);
  return shape;
}

/**
 * `lib.fromOBJ(path, opts?)` — import a Wavefront OBJ polygon mesh as
 * validated faceted B-rep solids. OBJ declares no unit, so coordinates are
 * read as mm. Each polygon face is split into triangles in its own plane
 * (ear clipping), so a non-convex n-gon cap keeps its shape; a non-planar or
 * self-intersecting polygon is refused because its triangulation would be a
 * guess. Texture coordinates, normals, groups and materials are ignored.
 * Point, line and free-form curve or surface statements are refused so
 * geometry is never silently dropped. Open, non-manifold and inward-facing
 * meshes are refused. Separate shells and sealed voids follow the 3MF rules.
 * With `{ allowOpen: true }`, a mesh with boundary edges (a scan patch or an
 * uncapped surface) is sewn into an open shell with `isSolid: false`.
 */
export async function fromOBJ(
  ctx: FromFileContext,
  path: string,
  opts: FromOBJOptions = {},
): Promise<Shape> {
  requirePath(path, 'fromOBJ', '.obj');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'fromOBJ');
  await initOcct();

  let result: ReturnType<typeof importObjBytes>;
  try {
    result = importObjBytes(buf, opts);
  } catch (e) {
    const detail = typeof e === 'number' ? `OCCT exception ${e}` : e instanceof Error ? e.message : String(e);
    const reason = e instanceof ObjImportError ? e.reason : 'kernel';
    const hint = {
      'too-many-triangles': 'kernel-failed.lib.fromOBJ.too-many-triangles — decimate the mesh or pass { maxTriangles } to permit a slower import.',
      parse: 'kernel-failed.lib.fromOBJ.parse — provide a text OBJ whose faces are planar simple polygons; triangulate non-planar faces and remove point, line and free-form statements in the source tool.',
      'not-solid': 'kernel-failed.lib.fromOBJ.not-solid — export a closed, consistently oriented mesh with outward-facing normals; raise { tolerance } if shared vertices are not bit-identical, or pass { allowOpen: true } to accept an open surface mesh as a shell.',
      kernel: 'kernel-failed.lib.fromOBJ.kernel — BRep construction failed inside the geometry kernel; reduce the triangle count in the source tool.',
    }[reason];
    throw new KernelError('feature.kernel-failed', `lib.fromOBJ: could not import ${absPath}: ${detail}`, undefined, hint);
  }

  const shape = ctx.session.createShape({
    kind: 'importedStl',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath,
      sourceFormat: 'obj',
      geometryKind: 'mesh',
      triangleCount: result.triangleCount,
      faceCount: result.faceCount,
      isSolid: result.isSolid,
    },
  });
  ctx.session.importedGeometry.set(shape.id, result.backend);
  return shape;
}

/**
 * `lib.fromPLY(path, opts?)` — import an ASCII or binary PLY
 * polygon mesh as validated faceted B-rep solids. PLY has no standard length
 * unit here, so coordinates are read as millimetres. Vertex x/y/z must be
 * scalar properties, and face indices must be a `vertex_indices` or
 * `vertex_index` list.
 * Additional scalar vertex/face properties such as normals and colours are
 * ignored. Planar simple polygons are ear-clipped; non-planar or
 * self-intersecting faces, open or non-manifold meshes and inward-facing
 * shells are refused; other elements, such as Blender loose edges, are read
 * and discarded. Separate solids and sealed cavities follow the same validated
 * rules as OBJ imports, and `{ allowOpen: true }` sews an open mesh into a
 * shell in the same way.
 */
export async function fromPLY(
  ctx: FromFileContext,
  path: string,
  opts: FromPLYOptions = {},
): Promise<Shape> {
  requirePath(path, 'fromPLY', '.ply');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'fromPLY');
  await initOcct();

  let result: ReturnType<typeof importPlyBytes>;
  try {
    result = importPlyBytes(buf, opts);
  } catch (error) {
    const detail = typeof error === 'number' ? `OCCT exception ${error}` : error instanceof Error ? error.message : String(error);
    const reason = error instanceof PlyImportError ? error.reason : 'kernel';
    const hint = {
      'too-many-triangles': 'kernel-failed.lib.fromPLY.too-many-triangles — decimate the mesh or pass { maxTriangles } to permit a slower import.',
      parse: 'kernel-failed.lib.fromPLY.parse — provide ASCII or binary PLY 1.0 with vertex x/y/z and face vertex_indices; triangulate non-planar faces and remove unsupported elements in the source tool.',
      'not-solid': 'kernel-failed.lib.fromPLY.not-solid — export a closed, consistently oriented mesh with outward-facing normals; raise { tolerance } if shared vertices are not bit-identical, or pass { allowOpen: true } to accept an open surface mesh as a shell.',
      kernel: 'kernel-failed.lib.fromPLY.kernel — BRep construction failed inside the geometry kernel; reduce the triangle count in the source tool.',
    }[reason];
    throw new KernelError('feature.kernel-failed', `lib.fromPLY: could not import ${absPath}: ${detail}`, undefined, hint);
  }

  const shape = ctx.session.createShape({
    kind: 'importedStl',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath,
      sourceFormat: 'ply',
      geometryKind: 'mesh',
      triangleCount: result.triangleCount,
      faceCount: result.faceCount,
      isSolid: result.isSolid,
    },
  });
  ctx.session.importedGeometry.set(shape.id, result.backend);
  return shape;
}

/** Fast display-only STL import. Preserves every triangle without building BRep topology. */
export async function meshFromSTL(ctx: FromFileContext, path: string): Promise<Shape> {
  requirePath(path, 'meshFromSTL', '.stl');
  const { buf, label: absPath } = await readStlSource(ctx, path, 'meshFromSTL');
  if (buf.byteLength > DISPLAY_STL_MAX_BYTES) {
    invalidArgs({
      api: 'lib.meshFromSTL(path)',
      path: 'path',
      gotText: `${absPath} (${buf.byteLength} bytes)`,
      requires: `an STL file no larger than ${DISPLAY_STL_MAX_MIB} MiB (the per-file limit is ${DISPLAY_STL_MAX_MIB} MiB)`,
      example: "lib.meshFromSTL('./parts/bracket.stl')",
      hintSlug: 'invalid-args.lib.meshFromSTL.file-too-large',
    });
  }
  let mesh: ReturnType<typeof decodeStlMesh>;
  try { mesh = decodeStlMesh(buf); }
  catch (e) { throw new KernelError('feature.kernel-failed', `lib.meshFromSTL: ${absPath} — ${e instanceof Error ? e.message : String(e)}`, undefined, 'kernel-failed.lib.meshFromSTL.parse — provide a readable ASCII or binary STL.'); }
  const shape = ctx.session.createShape({ kind: 'importedMesh', params: {}, inputs: {}, metadata: { sourcePath: absPath, geometryKind: 'display-mesh', triangleCount: mesh.indices.length / 3 } });
  ctx.session.importedGeometry.set(shape.id, new MeshBackend(mesh.positions, mesh.indices));
  return shape;
}

/** Options for `lib.meshFromGLB`. */
export type MeshFromGLBOptions = DecodeGlbMeshOptions;

/**
 * `lib.meshFromGLB(path, opts?)` — import a composite GLB as a display-only
 * body. Each glTF primitive becomes a RuntimeSubMesh with its own PBR
 * material, UVs and vertex colours (PCB assemblies keep solder mask, copper,
 * gold pads and component bodies). Transforms are flattened, glTF Y-up is
 * rotated to kernelCAD Z-up, and units come from the asset extras, else a
 * pre-0.17 kernelCAD export keeps its raw millimetres, else the glTF metre
 * default; `opts.units` overrides all. The decision is recorded in
 * `metadata.units`, `metadata.unitScale` and `metadata.unitSource`.
 * No BRep: booleans, volume, face queries and solid exports are unavailable.
 */
export async function meshFromGLB(
  ctx: FromFileContext,
  path: string,
  opts: MeshFromGLBOptions = {},
): Promise<Shape> {
  requirePath(path, 'meshFromGLB', '.glb');
  const absPath = resolveScriptRelativePath(ctx.scriptDir, path);
  const buf = await readOrThrow(absPath, path, 'meshFromGLB');
  if (buf.byteLength > DISPLAY_STL_MAX_BYTES) {
    invalidArgs({
      api: 'lib.meshFromGLB(path)',
      path: 'path',
      gotText: `${absPath} (${buf.byteLength} bytes)`,
      requires: `a GLB file no larger than ${DISPLAY_STL_MAX_MIB} MiB`,
      example: "lib.meshFromGLB('./parts/board.glb')",
      hintSlug: 'invalid-args.lib.meshFromGLB.file-too-large',
    });
  }
  let mesh: Awaited<ReturnType<typeof decodeGlbMesh>>;
  try {
    mesh = await decodeGlbMesh(buf, opts);
  } catch (e) {
    throw new KernelError(
      'feature.kernel-failed',
      `lib.meshFromGLB: ${absPath} — ${e instanceof Error ? e.message : String(e)}`,
      undefined,
      'kernel-failed.lib.meshFromGLB.parse — provide a valid binary .glb with triangle mesh primitives.',
    );
  }
  const shape = ctx.session.createShape({
    kind: 'importedMesh',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath, sourceFormat: 'glb', geometryKind: 'display-mesh',
      triangleCount: mesh.indices.length / 3, materialGroupCount: mesh.subMeshes.length,
      units: mesh.units, unitScale: mesh.unitScale, unitSource: mesh.unitSource,
    },
  });
  ctx.session.importedGeometry.set(shape.id, new MeshBackend(mesh.positions, mesh.indices, mesh.subMeshes));
  return shape;
}

/**
 * `lib.fromSTL(path, opts?)` — import an STL mesh as a Shape.
 *
 * WHAT YOU ACTUALLY GET: STL is triangles, not analytic geometry. The
 * importer sews the facets back into topology and, when they close, promotes
 * them to a valid solid — so booleans, volume, mass properties, bbox and
 * export all work. But the faces remain planar facets: a hole that was a
 * cylinder in the source CAD is now a fan of quads. Operations that depend on
 * analytic surfaces — `fillet`/`chamfer` on a "curved" edge, canonical face
 * refs, hole detection — will not behave as they do on STEP or BREP input.
 * Prefer `lib.fromSTEP` or `lib.fromBREP` whenever the source is available.
 *
 * A mesh that does not close into a valid solid is refused by default rather
 * than returned as an open shell; see `opts.allowOpen`.
 *
 * A hollow part's sealed void (an inward-facing shell inside an outward-facing
 * one) is imported as an inner shell of the solid around it.
 *
 * `path` may also be a base64 `data:` URI (`data:model/stl;base64,...`).
 */
export async function fromSTL(
  ctx: FromFileContext,
  path: string,
  opts: FromSTLOptions = {},
): Promise<Shape> {
  requirePath(path, 'fromSTL', '.stl');
  const { buf, label: absPath } = await readStlSource(ctx, path, 'fromSTL');

  await initOcct();
  let result: ReturnType<typeof importStlBytes>;
  try {
    result = importStlBytes(buf, {
      tolerance: opts.tolerance,
      maxTriangles: opts.maxTriangles,
    });
  } catch (e) {
    if (e instanceof StlParseError && e.reason === 'too-many-triangles') {
      throw new KernelError(
        'feature.kernel-failed',
        `lib.fromSTL: ${absPath} — ${e.message}`,
        undefined,
        'kernel-failed.lib.fromSTL.too-many-triangles — decimate the mesh in the source tool, or pass { maxTriangles } to opt into a slow import.',
      );
    }
    if (e instanceof StlParseError) {
      throw new KernelError(
        'feature.kernel-failed',
        `lib.fromSTL: could not read STL at ${absPath}: ${e.message}`,
        undefined,
        'kernel-failed.lib.fromSTL.parse — file is not a valid ASCII or binary STL.',
      );
    }
    const detail = typeof e === 'number' ? `OCCT exception ${e}` : e instanceof Error ? e.message : String(e);
    throw new KernelError(
      'feature.kernel-failed',
      `lib.fromSTL: kernel failed while importing ${absPath}: ${detail}`,
      undefined,
      'kernel-failed.lib.fromSTL.kernel — BRep import failed inside the geometry kernel. For a faceted solid, try reducing triangle count in the source tool. For display only, use lib.meshFromSTL where the asset fits its file limit.',
    );
  }

  if (!result.isSolid && !opts.allowOpen) {
    result.backend.dispose?.();
    throw new KernelError(
      'feature.kernel-failed',
      `lib.fromSTL: ${absPath} is not watertight — its ${result.triangleCount} triangles ` +
        'sewed into an open shell, not a closed solid. Volume and booleans would be undefined.',
      undefined,
      'kernel-failed.lib.fromSTL.open-mesh — repair the mesh (close holes, fix flipped normals) in the source tool, raise { tolerance } if shared vertices are not bit-identical, pass { allowOpen: true } to accept the open shell deliberately, or use lib.meshFromSTL(path) for a display-only part (no BRep, fast, any mesh).',
      { kind: 'fix-arg', field: 'path' },
    );
  }

  const shape = ctx.session.createShape({
    kind: 'importedStl',
    params: {},
    inputs: {},
    metadata: {
      sourcePath: absPath,
      // Provenance the agent (and `inspect`) can read back: this geometry is
      // faceted, not analytic. Kept as plain scalars so the metadata walker
      // stays happy.
      geometryKind: 'mesh',
      triangleCount: result.triangleCount,
      isSolid: result.isSolid,
    },
  });
  ctx.session.importedGeometry.set(shape.id, result.backend);
  return shape;
}
