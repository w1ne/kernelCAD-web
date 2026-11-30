// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// IGES is translated to a triangle mesh by occt-import-js, then the mesh is
// rebuilt as a validated faceted B-rep through the same topology checks as
// OBJ and PLY. Analytic IGES surfaces and source assembly metadata are not
// retained.

import {
  importPolygonMesh,
  PolygonMeshImportError,
  type PolygonTriangleMesh,
} from './importPolygonMesh';
import { STL_DEFAULT_MAX_TRIANGLES } from '../../../shared/mesh/stlInfo';

export interface ImportIgesOptions {
  /** Vertex-weld tolerance in mm (default 1e-6). */
  tolerance?: number;
  /** Maximum translated triangles (default 200000; checked after OCCT tessellation). */
  maxTriangles?: number;
  /** Absolute chord deflection in mm used to tessellate IGES surfaces (default 0.05). */
  linearDeflectionMm?: number;
  /** Angular deflection in radians used to tessellate IGES surfaces (default 0.5). */
  angularDeflectionRad?: number;
}

export interface ImportIgesResult {
  backend: ReturnType<typeof importPolygonMesh>['backend'];
  isSolid: true;
  triangleCount: number;
  faceCount: number;
  linearDeflectionMm: number;
  angularDeflectionRad: number;
}

export type IgesImportFailure = 'invalid-options' | 'kernel' | 'parse' | 'too-many-triangles' | 'not-solid';

type IgesOptionName = 'tolerance' | 'maxTriangles' | 'linearDeflectionMm' | 'angularDeflectionRad';

export class IgesImportError extends Error {
  readonly reason: IgesImportFailure;
  readonly option?: IgesOptionName;
  readonly received?: number;
  readonly requires?: string;

  constructor(
    reason: IgesImportFailure,
    message: string,
    invalidOption?: { option: IgesOptionName; received: number; requires: string },
  ) {
    super(message);
    this.reason = reason;
    this.option = invalidOption?.option;
    this.received = invalidOption?.received;
    this.requires = invalidOption?.requires;
    this.name = 'IgesImportError';
  }
}

interface NumberArrayLike {
  readonly length: number;
  readonly [index: number]: number;
}

interface IgesMesh {
  attributes?: { position?: { array?: NumberArrayLike } };
  index?: { array?: NumberArrayLike };
  brep_faces?: readonly unknown[];
}

interface IgesReadResult {
  success?: boolean;
  meshes?: readonly IgesMesh[];
}

interface IgesReader {
  ReadIgesFile(bytes: Uint8Array, params: Record<string, unknown> | null): IgesReadResult;
}

let readerPromise: Promise<IgesReader> | undefined;

function loadIgesReader(): Promise<IgesReader> {
  readerPromise ??= import('occt-import-js').then(({ default: factory }) =>
    (factory as unknown as () => Promise<IgesReader>)(),
  );
  return readerPromise;
}

function positiveFinite(
  value: number | undefined,
  fallback: number,
  name: Exclude<IgesOptionName, 'maxTriangles'>,
): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || resolved <= 0) {
    const requires = 'a finite positive number';
    throw new IgesImportError('invalid-options', `${name} must be ${requires}.`, {
      option: name,
      received: resolved,
      requires,
    });
  }
  return resolved;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    const requires = 'a positive safe integer';
    throw new IgesImportError('invalid-options', `maxTriangles must be ${requires}.`, {
      option: 'maxTriangles',
      received: resolved,
      requires,
    });
  }
  return resolved;
}

interface IndexedIgesMesh {
  points: NumberArrayLike;
  indices: NumberArrayLike;
}

interface IgesMeshBatch {
  meshes: IndexedIgesMesh[];
  indexCount: number;
  faceCount: number;
}

function inspectMeshes(meshes: readonly IgesMesh[], maxTriangles: number): IgesMeshBatch {
  const indexedMeshes: IndexedIgesMesh[] = [];
  let indexCount = 0;
  let faceCount = 0;
  for (const mesh of meshes) {
    const points = mesh.attributes?.position?.array;
    const indices = mesh.index?.array;
    if (!points || !indices || points.length % 3 !== 0 || indices.length === 0 || indices.length % 3 !== 0) {
      throw new IgesImportError('parse', 'OCCT returned an IGES mesh without valid triangle arrays.');
    }
    indexCount += indices.length;
    faceCount += mesh.brep_faces?.length ?? 0;
    if (indexCount / 3 > maxTriangles) {
      throw new IgesImportError(
        'too-many-triangles',
        `IGES tessellation exceeded the ${maxTriangles}-triangle import limit. Raise maxTriangles or reduce linearDeflectionMm.`,
      );
    }
    indexedMeshes.push({ points, indices });
  }
  if (indexCount === 0) throw new IgesImportError('parse', 'IGES file contains no triangulated geometry.');
  return { meshes: indexedMeshes, indexCount, faceCount };
}

function appendMeshPositions(mesh: IndexedIgesMesh, positions: Float64Array, offset: number): number {
  let writeAt = offset;
  for (let i = 0; i < mesh.indices.length; i++) {
    const vertex = mesh.indices[i]!;
    if (!Number.isSafeInteger(vertex) || vertex < 0 || vertex * 3 + 2 >= mesh.points.length) {
      throw new IgesImportError('parse', `OCCT returned an invalid IGES triangle index at ${i}.`);
    }
    const x = mesh.points[vertex * 3]!;
    const y = mesh.points[vertex * 3 + 1]!;
    const z = mesh.points[vertex * 3 + 2]!;
    if (![x, y, z].every(Number.isFinite)) {
      throw new IgesImportError('parse', `OCCT returned a non-finite IGES vertex at index ${vertex}.`);
    }
    positions[writeAt++] = x;
    positions[writeAt++] = y;
    positions[writeAt++] = z;
  }
  return writeAt;
}

function triangleSoup(meshes: readonly IgesMesh[], maxTriangles: number): PolygonTriangleMesh {
  const batch = inspectMeshes(meshes, maxTriangles);
  // Expand indexed vertices into nine coordinates per triangle.
  const positions = new Float64Array(batch.indexCount * 3);
  let writeAt = 0;
  for (const mesh of batch.meshes) writeAt = appendMeshPositions(mesh, positions, writeAt);
  return { positions, triangleCount: batch.indexCount / 3, faceCount: batch.faceCount };
}

/** Translate IGES bytes to a validated faceted B-rep solid in millimetres. */
export async function importIgesBytes(
  bytes: Uint8Array,
  options: ImportIgesOptions = {},
): Promise<ImportIgesResult> {
  if (bytes.length === 0) throw new IgesImportError('parse', 'IGES file is empty.');

  const tolerance = positiveFinite(options.tolerance, 1e-6, 'tolerance');
  const maxTriangles = positiveInteger(options.maxTriangles, STL_DEFAULT_MAX_TRIANGLES);
  const linearDeflectionMm = positiveFinite(options.linearDeflectionMm, 0.05, 'linearDeflectionMm');
  const angularDeflectionRad = positiveFinite(options.angularDeflectionRad, 0.5, 'angularDeflectionRad');

  let parsed: IgesReadResult;
  try {
    const reader = await loadIgesReader();
    parsed = reader.ReadIgesFile(bytes, {
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: linearDeflectionMm,
      angularDeflection: angularDeflectionRad,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new IgesImportError('parse', `OCCT could not translate the IGES file: ${detail}`);
  }
  if (!parsed?.success || !Array.isArray(parsed.meshes) || parsed.meshes.length === 0) {
    throw new IgesImportError('parse', 'OCCT could not find supported IGES mesh geometry.');
  }

  const mesh = triangleSoup(parsed.meshes, maxTriangles);
  try {
    const result = importPolygonMesh(mesh, tolerance, 'IGES');
    return { ...result, linearDeflectionMm, angularDeflectionRad };
  } catch (error) {
    if (error instanceof PolygonMeshImportError) {
      throw new IgesImportError('not-solid', error.message);
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new IgesImportError('kernel', `OCCT could not build the faceted B-rep: ${detail}`);
  }
}
