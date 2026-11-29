// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/mcp/tools/exportModel.ts
//
// Unified write-side export MCP tool. ONE tool, format-enum-dispatched —
// discoverable via list_api as the single entry "export the model to a file".
// Replaces the legacy `export_stl` shim (removed in the C2 cull).
//
// Format enum: stl | step | brep | dxf | 3mf | glb | asset-pack | obj | ply | usd | svg-drawing | pdf-drawing | urdf | srdf | sdf-gazebo | usd-isaac | bom-csv | bom-json | bend-table.
// URDF / SDF-Gazebo exports also write companion meshes/<part>.stl files
// next to output_path (the emitted XML references them by relative path);
// the written paths are reported in `mesh_files`. A multi-part DXF export
// writes parts/<part>.dxf the same way, reported in `part_files`.

import { safeWriteFile } from '../../script-runtime/safeWriteFile';
import { summarizeScene, unavailableSceneSummary, type SceneSummary } from '../../script-runtime/sceneSummary';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { initOcct } from '../../../kernel/backends/occt/occtBackend';
import {
  runAndExport,
  type DrawingReport,
  type ExportFormat,
  type ExportOptions,
  type ExportResult,
  type ExportGeometryQualitySummary,
  type QualityGateMode,
  type ExportQualityGateInput,
} from '../../script-runtime/export';
import type { CompilerDiagnostic } from '../../../shared/diagnostics/diagnostic';
import { withNextActions } from '../../../shared/diagnostics/diagnostic';
import { validateOutputPath } from '../../script-runtime/safeOutputPath';
import { loadMcpScriptSource } from '../runMcpScript';
import type { GcodeStats } from '../../../kernel/export/gcode/gcodeHeaderParser';
import type { StressInfillReport } from '../../script-runtime/stressInfillExport';
import type { MeshDeviationReport } from '../../../kernel/backends/occt/backendMesh';
import { infillOutput, withInfillOutDir, type StressInfillImages } from './stressInfillRenders';

type ModelExportOptions<T = ExportOptions> = T extends ExportOptions
  ? Omit<T, 'format'> & { format?: T['format'] }
  : never;

export interface ExportModelInput {
  file?: string;
  code?: string;
  output_path: string;
  format: ExportFormat;
  feature_id?: string;
  /** Per-format options. An optional discriminator must match the outer format. */
  options?: ModelExportOptions;
  /** Skip the default STL/STEP validity and watertightness gates. */
  no_verify?: boolean;
  /** Geometry-quality gate for stl/step/brep/3mf/obj/ply/gcode: 'warn' (default), 'block' or 'off'. */
  qualityGate?: QualityGateMode;
  /** Gate threshold override: faces below this BREP area (mm²) are tiny. Default 0.01. */
  tiny_face_area_mm2?: number;
  /** Gate threshold override: edges below this length (mm) are short. Default 0.1. */
  short_edge_length_mm?: number;
}

export interface ExportModelOutput {
  ok: boolean;
  sceneSummary?: SceneSummary;
  output_path?: string;
  byte_count?: number;
  /** Total features in the script, not the count contributing to the exported shape. */
  feature_count?: number;
  /** The format actually used for export; echoed for receipt-side dispatching. */
  format?: ExportFormat;
  /** Companion mesh files written next to output_path (URDF / SDF exports
   *  reference per-link meshes by relative path). */
  mesh_files?: string[];
  /** Per-part DXF files written next to output_path (`parts/<part>.dxf`) for a
   *  multi-part dxf export with the default `layout: 'per-part'`. */
  part_files?: string[];
  /** bend-table: the CSV files written (one per tube) inside the `output_path` directory. */
  table_files?: string[];
  /** svg-drawing / pdf-drawing placement report: visible `placed` / `overlapped`
   *  and suppressed counts, datum frame, profile, stable review IDs and labels. */
  drawing_report?: DrawingReport;
  /** 3mf with options.infill: band table, saving estimate, FEA peaks, PNGs. */
  infill?: StressInfillReport & { images: StressInfillImages };
  /** dxf of a flat or sheet-metal part: sheet thickness (mm) and bend count,
   *  which the DXF itself does not carry. */
  sheet?: { thickness_mm: number; bend_count: number };
  /** Slicer predictions and generator identity from the retained G-code header. */
  gcode_stats?: GcodeStats;
  /** Export-time tiny-face / short-edge screen (gated formats, qualityGate not 'off'). */
  geometryQuality?: ExportGeometryQualitySummary;
  /** Sampled one-sided B-rep surface distance to the triangles in the exported mesh file. */
  mesh_deviation?: MeshDeviationReport;
  diagnostics?: CompilerDiagnostic[];
  error?: string;
}

function validateExportModelInput(input: ExportModelInput): string | undefined {
  const { output_path, format } = input;

  if (!output_path || typeof output_path !== 'string') {
    return 'Required: output_path';
  }
  if (!format || typeof format !== 'string') {
    return 'Required: format';
  }
  return undefined;
}

async function writeExportPayload(
  finalPath: string,
  result: ExportResult,
  meshFiles: string[],
): Promise<string | undefined> {
  try {
    if (result.tables !== undefined) {
      // bend-table: `finalPath` is a directory holding one CSV per tube.
      await mkdir(finalPath, { recursive: true });
      for (const t of result.tables) {
        const tablePath = resolve(finalPath, t.relPath);
        await writeFile(tablePath, Buffer.from(t.bytes));
        meshFiles.push(tablePath);
      }
      return undefined;
    }
    await mkdir(dirname(finalPath), { recursive: true });
    // The bytes are written as they are: a copy doubles a large STL in memory.
    await writeFile(finalPath, result.bytes);
    // Robot-description exports (URDF / SDF) reference per-link mesh files
    // by relative path — write them next to the output file so the
    // document is consumable as-is.
    for (const m of result.meshes ?? []) {
      const meshPath = resolve(dirname(finalPath), m.relPath);
      await mkdir(dirname(meshPath), { recursive: true });
      // Companion files (multi-part DXF parts/, URDF meshes) land in
      // subdirectories the caller did not name: refuse symlinks and
      // protected paths per file.
      const bad = await safeWriteFile(meshPath, Buffer.from(m.bytes));
      if (bad !== undefined) return bad;
      meshFiles.push(meshPath);
    }
  } catch (e) {
    return `Cannot write to ${finalPath}: ${e instanceof Error ? e.message : String(e)}`;
  }
  return undefined;
}

/** Bytes written for the primary output; bend-table has no primary file, so the CSV total. */
function writtenByteCount(result: ExportResult): number {
  return result.tables?.reduce((n, t) => n + t.bytes.byteLength, 0) ?? result.bytes.byteLength;
}

/** Companion files go in `part_files` for a multi-part DXF, `mesh_files`
 *  for robot-description meshes; nothing when none were written. */
function companionFilesField(
  format: ExportFormat,
  files: string[],
): Pick<ExportModelOutput, 'mesh_files' | 'part_files' | 'table_files'> {
  if (files.length === 0) return {};
  if (format === 'bend-table') return { table_files: files };
  return format === 'dxf' ? { part_files: files } : { mesh_files: files };
}

/** Optional format receipts; slicer predictions require a successful G-code export. */
function exportMetadataFields(
  format: ExportFormat,
  result: ExportResult,
  hasErrors: boolean,
): Pick<ExportModelOutput, 'drawing_report' | 'sheet' | 'gcode_stats' | 'mesh_deviation'> {
  return {
    ...(result.drawingReport === undefined ? {} : { drawing_report: result.drawingReport }),
    ...(result.sheet === undefined ? {} : { sheet: { thickness_mm: result.sheet.thicknessMm, bend_count: result.sheet.bendCount } }),
    ...(format === 'gcode' && !hasErrors && result.gcodeStats !== undefined && Object.keys(result.gcodeStats).length > 0 ? { gcode_stats: result.gcodeStats } : {}),
    ...(result.mesh_deviation === undefined ? {} : { mesh_deviation: result.mesh_deviation }),
  };
}

/** Gate settings from the tool's top-level keys (shared with target:'part'). */
export function qualityGateInput(input: Pick<ExportModelInput, 'qualityGate' | 'tiny_face_area_mm2' | 'short_edge_length_mm'>): ExportQualityGateInput {
  return {
    ...(input.qualityGate === undefined ? {} : { mode: input.qualityGate }),
    ...(input.tiny_face_area_mm2 === undefined ? {} : { tiny_face_area_mm2: input.tiny_face_area_mm2 }),
    ...(input.short_edge_length_mm === undefined ? {} : { short_edge_length_mm: input.short_edge_length_mm }),
  };
}

function modelExportOptions({ format, options, no_verify }: ExportModelInput): ExportOptions | undefined {
  // The runtime owns the format mismatch diagnostic for an explicit discriminator.
  const skipVerification = (format === 'stl' || format === 'step') && no_verify;
  if (!options && !skipVerification) return undefined;
  return { ...options, format: options?.format ?? format, ...(skipVerification ? { verify: false } : {}) } as ExportOptions;
}

/**
 * MCP `export_model` tool — runs a kernelCAD script and writes the geometry
 * to `output_path` in the requested `format`. The single, unified write-side
 * export entry point. (The legacy `export_stl` shim was removed in C2.)
 *
 * Pass either `{ file }` (path on disk) or `{ code }` (inline source),
 * plus a required `output_path` and `format`. Optional `feature_id` selects
 * which feature to export (default: last returned shape). Optional `options`
 * carries per-format knobs (see the kernelcad-mcp skill for the per-format
 * keys).
 *
 * STL and STEP exports run validity checks by default; STEP also checks the
 * source B-rep. A failing shape still writes the file for inspection and
 * returns its diagnostic unless `{ no_verify: true }`.
 *
 * Returns `{ ok, output_path, byte_count, feature_count, format, diagnostics }`.
 */
export async function exportModelTool(input: ExportModelInput): Promise<ExportModelOutput> {
  const { output_path, format, feature_id } = input;

  const inputError = validateExportModelInput(input);
  if (inputError !== undefined) {
    return { ok: false, error: inputError };
  }

  const source = await loadMcpScriptSource(input);
  if (!source.ok) return source;

  await initOcct();

  const effectiveOptions = withInfillOutDir(format, modelExportOptions(input), output_path);

  let result;
  let sceneSummary = unavailableSceneSummary();
  try {
    result = await runAndExport({
      onBuild: root => { sceneSummary = summarizeScene(root); },
      code: source.code,
      fileName: source.fileName,
      format,
      feature_id,
      options: effectiveOptions,
      scriptDir: input.file !== undefined ? dirname(resolve(input.file)) : undefined,
      qualityGate: qualityGateInput(input),
    });
  } catch (e) {
    return {
      ok: false, sceneSummary,
      error: `Export failed: ${e instanceof Error ? e.message : String(e)}`,
    };
  }

  // Write-then-fail: a verify-gate failure (export.mesh.not-watertight)
  // still carries the mesh bytes — write the file for inspection BEFORE
  // failing the call, same contract as export_part. Other fatal paths
  // return empty bytes and fail without writing.
  const errorDiagnostics = result.diagnostics.filter(d => d.severity === 'error');
  const geometryQuality = result.geometryQuality === undefined ? {} : { geometryQuality: result.geometryQuality };
  if (errorDiagnostics.length > 0 && result.bytes.length === 0) {
    return {
      ok: false, sceneSummary,
      diagnostics: withNextActions(result.diagnostics),
      feature_count: result.featureCount,
      format,
      ...geometryQuality,
    };
  }

  const pathCheck = validateOutputPath(output_path);
  if (!pathCheck.ok) {
    return { ok: false, sceneSummary, error: pathCheck.error };
  }
  const finalPath = pathCheck.resolved!;

  const meshFiles: string[] = [];
  const writeError = await writeExportPayload(finalPath, result, meshFiles);
  if (writeError !== undefined) {
    return { ok: false, sceneSummary, error: writeError };
  }

  const diagnostics = [...result.diagnostics];
  const infill = await infillOutput(result.infillReport, input.options, diagnostics);

  return {
    ok: errorDiagnostics.length === 0,
    sceneSummary,
    output_path: finalPath,
    byte_count: writtenByteCount(result),
    feature_count: result.featureCount,
    format,
    ...companionFilesField(format, meshFiles),
    ...exportMetadataFields(format, result, errorDiagnostics.length > 0),
    ...infill,
    ...geometryQuality,
    diagnostics: withNextActions(diagnostics),
  };
}
