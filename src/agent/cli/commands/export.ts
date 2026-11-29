import type { GcodeStats } from '../../../kernel/export/gcode/gcodeHeaderParser';
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { Command } from 'commander';
import type { Stats } from 'node:fs';
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { resolve, dirname, basename, join } from 'node:path';
import { initOcct } from '../../../kernel/backends/occt/occtBackend';
import {
  runAndExport,
  runAndExportParts,
  stlNotWatertightDiagnostic,
  type DrawingReport,
  type ExportFormat,
  type ExportOptions,
  type ExportResult,
  type PartStlExport,
} from '../../script-runtime/export';
import { formatHuman } from '../../../shared/diagnostics/formatter';
import type { CompilerDiagnostic } from '../../../shared/diagnostics/diagnostic';
import { withNextActions } from '../../../shared/diagnostics/diagnostic';
import { kernelErrorToDiagnostic } from '../../script-runtime/kernelErrorToDiagnostic';
import { readScriptOrDiagnostic } from '../lib/readScript';
import type { ExportGeometryQualitySummary, ExportQualityGateInput } from '../../script-runtime/exportQualityGate';
import { addQualityGateOptions, formatQualityGateLine, parseQualityGateFlags, type QualityGateCliOpts } from '../lib/qualityGateFlags';

/** Structured `cli.file-write` diagnostic from an output mkdir/write failure. */
function fileWriteDiagnostic(e: unknown): CompilerDiagnostic {
  return {
    target: 'export-occt', code: 'cli.file-write', severity: 'error',
    message: e instanceof Error ? e.message : String(e),
    hint: 'Check that the output path is writable and that -o points at a directory when exporting multiple parts.',
  };
}

export interface ExportInput {
  file: string;
  format: ExportFormat;
  out: string;
  /** Watertight verify gate for STL/STEP; default-on (`--no-verify` to skip). */
  verify?: boolean;
  /** Output path for a numeric authored connector sidecar. */
  connectorManifest?: string;
  /** Catalog identity required for a connector-manifest sidecar. */
  manifestPartId?: string;
  /** Catalog family required for a connector-manifest sidecar. */
  manifestFamily?: string;
  explode?: number;
  explodeMode?: string;
  balloons?: boolean;
  partsList?: boolean;
  /** pdf-drawing sheet and title-block flags (`--sheet`, `--projection`, …). */
  sheet?: string;
  projection?: string;
  title?: string;
  revision?: string;
  material?: string;
  /** Per-format options bag (the MCP export tool's `options`); `format` is
   *  filled in from the positional format when omitted. */
  options?: Record<string, unknown>;
  /** Geometry-quality gate (`--quality-gate`, threshold flags); default warn. */
  qualityGate?: ExportQualityGateInput;
}

export interface ExportCliResult {
  exitCode: number;
  bytesWritten: number;
  diagnostics: CompilerDiagnostic[];
  /** Companion mesh files written next to the output (URDF / SDF exports). */
  meshFiles?: string[];
  /** svg-drawing / pdf-drawing placement report. */
  drawingReport?: DrawingReport;
  /** `bend-table`: the CSV files written, one per tube, inside the `--out` directory. */
  tableFiles?: string[];
  /** Predictions reported by the G-code generator. */
  gcodeStats?: GcodeStats;
  geometryQuality?: ExportGeometryQualitySummary;
}

/** Parse `--options <json>`: a JSON object, `format` defaulted to the
 *  positional format. Returns an error string for anything else. */
export function parseExportOptionsFlag(
  raw: string | undefined,
  format: string,
): { ok: true; options?: Record<string, unknown> } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { ok: false, error: `--options must be a JSON object: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: '--options must be a JSON object, e.g. \'{"autoAnnotate":true}\'.' };
  }
  const options = parsed as Record<string, unknown>;
  return { ok: true, options: { format, ...options } };
}

function manifestOptionError(input: Pick<ExportInput, 'format' | 'connectorManifest' | 'manifestPartId' | 'manifestFamily'>): string | undefined {
  const values = [input.connectorManifest, input.manifestPartId, input.manifestFamily];
  if (!values.some((value) => value !== undefined)) return undefined;
  if (values.some((value) => value === undefined)) {
    return '--connector-manifest, --manifest-part-id, and --manifest-family must be provided together.';
  }
  if (input.format !== 'step') {
    return '--connector-manifest is only supported for STEP exports.';
  }
  return undefined;
}

function invalidManifestOptionsResult(message: string): ExportCliResult {
  return {
    exitCode: 2,
    bytesWritten: 0,
    diagnostics: withNextActions([{
      target: 'export-occt',
      code: 'cli.invalid-args',
      severity: 'error',
      message,
      hint: 'Pass all three connector-manifest options with a STEP export, or omit all three.',
    }]),
  };
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && ((error as { code?: unknown }).code === 'ENOENT'
      || (error as { code?: unknown }).code === 'ENOTDIR');
}

function isExistingPathError(error: unknown): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error as { code?: unknown }).code === 'EEXIST';
}

/** Resolve the deepest existing path segment so sibling paths through a
 * symlinked directory compare as one output target even before either file
 * exists. Fall back to the lexical absolute path on inaccessible paths; the
 * normal write diagnostic remains responsible for reporting that failure. */
async function canonicalOutputPath(path: string): Promise<string> {
  const absolute = resolve(path);
  let probe = absolute;
  const missingSegments: string[] = [];
  while (true) {
    try {
      return join(await realpath(probe), ...missingSegments);
    } catch (error) {
      if (!isMissingPathError(error)) return absolute;
      const parent = dirname(probe);
      if (parent === probe) return absolute;
      missingSegments.unshift(basename(probe));
      probe = parent;
    }
  }
}

async function existingFileIdentity(path: string): Promise<{ dev: number; ino: number } | undefined> {
  try {
    const info = await stat(path);
    return { dev: info.dev, ino: info.ino };
  } catch {
    // The normal output write produces the user-facing diagnostic for paths
    // that cannot be stat'ed or written. No identity is available to compare.
    return undefined;
  }
}

async function outputPathEntryExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Resolve a manifest path through its parent directory and establish the
 * directory boundary relied on by atomic sidecar publication. Node pathname
 * APIs cannot hold a directory descriptor across validation and publication,
 * so every resolved ancestor must be owned by the current user or root, and
 * must not allow an untrusted user to replace the next child entry.
 */
interface ManifestAncestor {
  path: string;
  info: Stats;
}

async function resolveManifestParent(requestedParent: string): Promise<string> {
  try {
    return await realpath(requestedParent);
  } catch (error) {
    throw new Error(
      `--connector-manifest parent '${requestedParent}' cannot be resolved: ${errorMessage(error)}`,
    );
  }
}

async function collectManifestAncestry(parent: string): Promise<ManifestAncestor[]> {
  const ancestry: ManifestAncestor[] = [];
  for (let directory = parent; ; directory = dirname(directory)) {
    let info: Stats;
    try {
      info = await stat(directory);
    } catch (error) {
      throw new Error(
        `--connector-manifest parent '${directory}' cannot be inspected: ${errorMessage(error)}`,
      );
    }
    if (!info.isDirectory()) {
      throw new Error(`--connector-manifest parent '${directory}' is not a directory.`);
    }
    ancestry.unshift({ path: directory, info });
    if (dirname(directory) === directory) break;
  }
  return ancestry;
}

function isTrustedManifestOwner(info: Stats, uid: number): boolean {
  return info.uid === uid || info.uid === 0;
}

function assertTrustedManifestParent(manifestParent: ManifestAncestor, uid: number): void {
  if (!isTrustedManifestOwner(manifestParent.info, uid)) {
    throw new Error(
      `--connector-manifest ancestry is unsafe: '${manifestParent.path}' must be owned by the current user or root.`,
    );
  }
  if ((manifestParent.info.mode & 0o022) !== 0) {
    throw new Error(
      `--connector-manifest parent '${manifestParent.path}' must not be writable by group or other users.`,
    );
  }
}

function assertTrustedManifestAncestors(ancestry: ManifestAncestor[], uid: number): void {
  for (let index = 0; index < ancestry.length - 1; index++) {
    const ancestor = ancestry[index];
    if (!isTrustedManifestOwner(ancestor.info, uid)) {
      const sticky = (ancestor.info.mode & 0o1000) !== 0;
      throw new Error(
        `--connector-manifest ancestry is unsafe: '${ancestor.path}' must be owned by the current user or root.${sticky ? ' A sticky ancestor is trusted only with such an owner.' : ''}`,
      );
    }
    if ((ancestor.info.mode & 0o022) === 0) continue;
    const child = ancestry[index + 1];
    const sticky = (ancestor.info.mode & 0o1000) !== 0;
    if (!sticky || child.info.uid !== uid) {
      throw new Error(
        `--connector-manifest ancestry is unsafe: '${ancestor.path}' is writable by group or other users and can replace '${child.path}'. A sticky ancestor must be trusted (owned by the current user or root).`,
      );
    }
  }
}

function assertTrustedManifestAncestry(ancestry: ManifestAncestor[]): void {
  if (process.platform === 'win32') return;
  const uid = typeof process.getuid === 'function' ? process.getuid() : undefined;
  if (uid === undefined) {
    throw new Error('--connector-manifest ancestry cannot determine the current user id.');
  }
  const manifestParent = ancestry.at(-1)!;
  assertTrustedManifestParent(manifestParent, uid);
  assertTrustedManifestAncestors(ancestry, uid);
}

async function trustedManifestPath(destination: string): Promise<string> {
  const requestedPath = resolve(destination);
  const requestedParent = dirname(requestedPath);
  const parent = await resolveManifestParent(requestedParent);
  const ancestry = await collectManifestAncestry(parent);
  assertTrustedManifestAncestry(ancestry);
  return join(parent, basename(requestedPath));
}

function manifestDestinationExistsError(path: string): Error & { code?: string } {
  const error = new Error(`connector manifest destination already exists: ${path}`) as Error & { code?: string };
  error.code = 'EEXIST';
  return error;
}

/** Detect lexical, symlink, case-folded, and pre-existing hard-link aliases.
 * Calling this again after writing the STEP also catches case-folded aliases
 * that cannot be observed until the output path exists. */
async function outputPathsAlias(first: string, second: string): Promise<boolean> {
  const [firstCanonical, secondCanonical] = await Promise.all([
    canonicalOutputPath(first),
    canonicalOutputPath(second),
  ]);
  if (firstCanonical === secondCanonical) return true;
  const [firstIdentity, secondIdentity] = await Promise.all([
    existingFileIdentity(first),
    existingFileIdentity(second),
  ]);
  return firstIdentity !== undefined
    && secondIdentity !== undefined
    && firstIdentity.dev === secondIdentity.dev
    && firstIdentity.ino === secondIdentity.ino;
}

/**
 * Publish a fresh sidecar from a private staging directory. The parent
 * boundary is checked above, then an atomic hard link publishes the complete
 * staged file only if the destination stays unused, so readers cannot observe
 * partial JSON or lose a concurrent writer's sidecar.
 *
 * @internal Exported solely for focused filesystem-boundary tests.
 */
export async function writeManifestSidecarAtomically(destination: string, contents: string): Promise<void> {
  const path = await trustedManifestPath(destination);
  if (await outputPathEntryExists(path)) throw manifestDestinationExistsError(path);

  const stagingDirectory = await mkdtemp(join(dirname(path), `.${basename(path)}.staging-`));
  try {
    // `mkdtemp` is private by default; make that invariant explicit before
    // placing the manifest bytes in the staging directory.
    await chmod(stagingDirectory, 0o700);
    const stagedPath = join(stagingDirectory, 'manifest.json');
    const handle = await open(stagedPath, 'wx', 0o600);
    try {
      await handle.writeFile(contents, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(stagedPath, path);
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

function postStepManifestAliasResult(
  bytes: Uint8Array,
  diagnostics: readonly CompilerDiagnostic[],
): ExportCliResult {
  return {
    exitCode: 1,
    bytesWritten: bytes.length,
    diagnostics: withNextActions([...diagnostics, {
      target: 'export-occt',
      code: 'cli.invalid-args',
      severity: 'error',
      message: 'The STEP output was written, but --connector-manifest now aliases it; the sidecar was not written.',
      hint: 'Choose a distinct --connector-manifest path and retry; the STEP output remains intact.',
    }]),
  };
}

function postStepManifestDestinationExistsResult(
  bytes: Uint8Array,
  diagnostics: readonly CompilerDiagnostic[],
): ExportCliResult {
  return {
    exitCode: 1,
    bytesWritten: bytes.length,
    diagnostics: withNextActions([...diagnostics, {
      target: 'export-occt',
      code: 'cli.invalid-args',
      severity: 'error',
      message: 'The STEP output was written, but --connector-manifest already exists or appeared concurrently; the sidecar was not written.',
      hint: 'Choose a distinct unused --connector-manifest path and retry; the STEP output remains intact.',
    }]),
  };
}

function postStepManifestWriteFailureResult(
  bytes: Uint8Array,
  diagnostics: readonly CompilerDiagnostic[],
  error: unknown,
): ExportCliResult {
  return {
    exitCode: 1,
    bytesWritten: bytes.length,
    diagnostics: withNextActions([...diagnostics, {
      target: 'export-occt',
      code: 'cli.file-write',
      severity: 'error',
      message: `The STEP output was written, but --connector-manifest could not be published: ${errorMessage(error)}`,
      hint: 'Choose a secure, writable, unused connector-manifest path and retry; the STEP output remains intact.',
    }]),
  };
}

type ExportTargetResolution =
  | { ok: true; outPath: string; trustedManifestOutput: string | undefined }
  | { ok: false; result: ExportCliResult };

async function prepareExportTargets(input: ExportInput): Promise<ExportTargetResolution> {
  const manifestError = manifestOptionError(input);
  if (manifestError !== undefined) return { ok: false, result: invalidManifestOptionsResult(manifestError) };
  const manifestPath = input.connectorManifest === undefined ? undefined : resolve(input.connectorManifest);
  const outPath = resolve(input.out);
  if (manifestPath !== undefined && await outputPathsAlias(outPath, manifestPath)) {
    return { ok: false, result: invalidManifestOptionsResult('--connector-manifest must not overwrite the STEP output path.') };
  }
  let trustedManifestOutput = manifestPath;
  if (trustedManifestOutput !== undefined) {
    try {
      trustedManifestOutput = await trustedManifestPath(trustedManifestOutput);
    } catch (error) {
      return { ok: false, result: invalidManifestOptionsResult(errorMessage(error)) };
    }
    if (await outputPathEntryExists(trustedManifestOutput)) {
      return { ok: false, result: invalidManifestOptionsResult('--connector-manifest must name an unused output path.') };
    }
  }
  return { ok: true, outPath, trustedManifestOutput };
}

/** pdf-drawing sheet / title-block flags, when any was passed. */
function pdfSheetFlags(input: ExportInput): Record<string, string> {
  if (input.format !== 'pdf-drawing') return {};
  const flags: Record<string, string | undefined> = {
    sheet: input.sheet, projection: input.projection, title: input.title,
    revision: input.revision, material: input.material,
  };
  return Object.fromEntries(Object.entries(flags).filter((e): e is [string, string] => e[1] !== undefined));
}

function drawingOptionsFor(input: ExportInput) {
  const drawing = input.format === 'svg-drawing' || input.format === 'pdf-drawing';
  const sheetFlags = pdfSheetFlags(input);
  return drawing && (
    input.explode !== undefined || input.explodeMode !== undefined || input.balloons === true || input.partsList === true ||
    Object.keys(sheetFlags).length > 0
  )
    ? {
        format: input.format as 'svg-drawing' | 'pdf-drawing',
        ...sheetFlags,
        ...(input.explode !== undefined || input.explodeMode !== undefined
          ? { exploded: { factor: input.explode ?? 1, mode: (input.explodeMode as 'radial' | 'mate-axis' | undefined) } }
          : {}),
        ...(input.balloons === true ? { balloons: true } : {}),
        ...(input.partsList === true ? { partsList: true } : {}),
      }
    : undefined;
}

function exportOptionsFor(
  input: ExportInput,
  drawingOptions: ReturnType<typeof drawingOptionsFor>,
): { options?: ExportOptions } | Record<string, never> {
  return input.options !== undefined || drawingOptions !== undefined
    ? {
        options: {
          ...(input.options !== undefined
            ? (((input.format === 'stl' || input.format === 'step') && input.verify === false
                ? { ...input.options, verify: false }
                : input.options) as object)
            : (input.format === 'stl' || input.format === 'step') && input.verify === false
              ? { format: input.format as 'stl' | 'step', verify: false }
              : {}),
          ...(drawingOptions ?? {}),
        } as unknown as ExportOptions,
      }
    : (input.format === 'stl' || input.format === 'step') && input.verify === false
      ? { options: { format: input.format as 'stl' | 'step', verify: false } }
      : {};
}

type ExportPublication =
  | { ok: true; meshFiles: string[]; tableFiles: string[] }
  | { ok: false; result: ExportCliResult };

async function publishExportOutputs(
  outPath: string,
  trustedManifestOutput: string | undefined,
  result: ExportResult,
): Promise<ExportPublication> {
  const meshFiles: string[] = [];
  const tableFiles: string[] = [];
  try {
    if (result.tables !== undefined) {
      // bend-table: `outPath` is a directory; each table is a file inside it.
      await mkdir(outPath, { recursive: true });
      for (const t of result.tables) {
        const tablePath = join(outPath, t.relPath);
        await writeFile(tablePath, t.bytes);
        tableFiles.push(tablePath);
      }
      return { ok: true, meshFiles, tableFiles };
    }
    await writeFile(outPath, result.bytes);
    if (trustedManifestOutput !== undefined) {
      if (await outputPathsAlias(outPath, trustedManifestOutput)) {
        return { ok: false, result: postStepManifestAliasResult(result.bytes, result.diagnostics) };
      }
      if (result.connectorManifest === undefined) {
        throw new Error('STEP export completed without the requested connector manifest.');
      }
      try {
        await writeManifestSidecarAtomically(
          trustedManifestOutput,
          `${JSON.stringify(result.connectorManifest, null, 2)}\n`,
        );
      } catch (error) {
        if (isExistingPathError(error)) {
          return { ok: false, result: postStepManifestDestinationExistsResult(result.bytes, result.diagnostics) };
        }
        return { ok: false, result: postStepManifestWriteFailureResult(result.bytes, result.diagnostics, error) };
      }
    }
    // Robot-description exports (URDF / SDF) reference per-link mesh files
    // by relative path — write them next to the output file so the
    // document is consumable as-is.
    for (const m of result.meshes ?? []) {
      const meshPath = join(dirname(outPath), m.relPath);
      await mkdir(dirname(meshPath), { recursive: true });
      await writeFile(meshPath, m.bytes);
      meshFiles.push(meshPath);
    }
  } catch (e) {
    return {
      ok: false,
      result: {
        exitCode: 1, bytesWritten: 0,
        diagnostics: withNextActions([...result.diagnostics, fileWriteDiagnostic(e)]),
      },
    };
  }
  return { ok: true, meshFiles, tableFiles };
}

/** Only a successful G-code export carries nonempty slicer predictions. */
function gcodeStatsField(
  format: ExportFormat,
  fatal: boolean,
  result: ExportResult,
): Pick<ExportCliResult, 'gcodeStats'> {
  return format === 'gcode' && !fatal && result.gcodeStats !== undefined && Object.keys(result.gcodeStats).length > 0
    ? { gcodeStats: result.gcodeStats }
    : {};
}

export async function exportScript(input: ExportInput): Promise<ExportCliResult> {
  const targets = await prepareExportTargets(input);
  if (!targets.ok) return targets.result;
  const { outPath, trustedManifestOutput } = targets;
  await initOcct();
  const read = await readScriptOrDiagnostic(input.file);
  if (!read.ok) {
    return { exitCode: 2, bytesWritten: 0, diagnostics: read.diagnostics };
  }
  const { filePath, code } = read;
  let result;
  try {
    const drawingOptions = drawingOptionsFor(input);
    result = await runAndExport({
      code,
      fileName: filePath,
      format: input.format,
      scriptDir: dirname(filePath),
      ...(trustedManifestOutput === undefined
        ? {}
        : {
            connectorManifest: {
              partId: input.manifestPartId!,
              family: input.manifestFamily!,
            },
          }),
      ...exportOptionsFor(input, drawingOptions),
      qualityGate: input.qualityGate,
    });
  } catch (e) {
    const diag = kernelErrorToDiagnostic(e, 'cli.export-exception');
    return {
      exitCode: 1, bytesWritten: 0,
      diagnostics: [diag],
    };
  }
  const fatal = result.diagnostics.filter(d => d.severity === 'error').length > 0;
  const geometryQuality = result.geometryQuality === undefined ? {} : { geometryQuality: result.geometryQuality };
  if (result.bytes.length === 0) {
    return { exitCode: 1, bytesWritten: 0, diagnostics: withNextActions(result.diagnostics), ...geometryQuality };
  }
  // Write-then-fail: a verify-gate failure (export.mesh.not-watertight)
  // still carries the mesh bytes, so the file is written for inspection
  // BEFORE the gate fails the command — same contract as part-mode.
  const published = await publishExportOutputs(outPath, trustedManifestOutput, result);
  if (!published.ok) return published.result;
  const { meshFiles, tableFiles } = published;
  return {
    exitCode: fatal ? 1 : 0,
    bytesWritten: result.tables !== undefined
      ? result.tables.reduce((n, t) => n + t.bytes.length, 0)
      : result.bytes.length,
    diagnostics: withNextActions(result.diagnostics),
    ...(meshFiles.length > 0 ? { meshFiles } : {}),
    ...(tableFiles.length > 0 ? { tableFiles } : {}),
    ...(result.drawingReport !== undefined ? { drawingReport: result.drawingReport } : {}),
    ...gcodeStatsField(input.format, fatal, result),
    ...geometryQuality,
  };
}

export interface ExportPartsCliInput {
  file: string;
  /** Part names to export; omit for all parts. */
  parts?: string[];
  /** Output directory for multi-part mode (`--parts all`, repeated `--part`). */
  outDir?: string;
  /** Output file path for single `--part NAME` mode. */
  outFile?: string;
  /** Watertight verify gate (STL/STEP); default-on (`--no-verify` to skip). */
  verify: boolean;
  qualityGate?: ExportQualityGateInput;
}

export interface WrittenPart {
  name: string;
  path: string;
  triangleCount: number;
  watertight: boolean;
}

export interface ExportPartsCliResult {
  exitCode: number;
  written: WrittenPart[];
  diagnostics: CompilerDiagnostic[];
  geometryQuality?: ExportGeometryQualitySummary;
}

function emptyPartsSelectionDiagnostic(input: ExportPartsCliInput): CompilerDiagnostic {
  return {
    target: 'export-occt', code: 'cli.invalid-args', severity: 'error',
    message: input.parts !== undefined && input.parts.length === 0
      ? 'No parts selected: the part selection is empty. Pass --part <name> (repeatable) or --parts all.'
      : 'The script resolved to zero assembly parts; nothing to export.',
    hint: 'Run `kernelcad parts <file>` to list the available part names.',
  };
}

async function writeSelectedParts(
  parts: readonly PartStlExport[],
  singleFile: string | undefined,
  input: ExportPartsCliInput,
  diagnostics: CompilerDiagnostic[],
): Promise<{ written: WrittenPart[]; failed: boolean }> {
  const written: WrittenPart[] = [];
  try {
    let outDir: string | undefined;
    if (singleFile === undefined) {
      outDir = resolve(input.outDir ?? input.outFile ?? '.');
      await mkdir(outDir, { recursive: true });
    }
    for (const p of parts) {
      const path = singleFile ?? join(outDir!, `${p.fileSafeName}.stl`);
      await writeFile(path, p.bytes);
      written.push({ name: p.name, path, triangleCount: p.triangleCount, watertight: p.report.ok });
      if (input.verify && !p.report.ok) {
        diagnostics.push(stlNotWatertightDiagnostic(p.report, undefined, p.name));
      }
    }
  } catch (e) {
    diagnostics.push(fileWriteDiagnostic(e));
    return { written, failed: true };
  }
  return { written, failed: false };
}

/**
 * Per-part STL export: run the script, resolve the returned Scene into
 * world-frame parts, write one binary STL per selected part. Files are
 * written even when a part fails the watertight gate (so the bad mesh can
 * be inspected), but the gate still fails the command with
 * `export.mesh.not-watertight` unless `verify` is false.
 */
export async function exportPartsScript(input: ExportPartsCliInput): Promise<ExportPartsCliResult> {
  await initOcct();
  const read = await readScriptOrDiagnostic(input.file);
  if (!read.ok) {
    return { exitCode: 2, written: [], diagnostics: read.diagnostics };
  }
  const { filePath, code } = read;
  let result;
  try {
    result = await runAndExportParts({
      code,
      fileName: filePath,
      scriptDir: dirname(filePath),
      ...(input.parts !== undefined ? { parts: input.parts } : {}),
      qualityGate: input.qualityGate,
    });
  } catch (e) {
    const diag = kernelErrorToDiagnostic(e, 'cli.export-exception');
    return { exitCode: 1, written: [], diagnostics: [diag] };
  }
  const fatal = result.diagnostics.some(d => d.severity === 'error');
  const geometryQuality = result.geometryQuality === undefined ? {} : { geometryQuality: result.geometryQuality };
  if (fatal) {
    return { exitCode: 1, written: [], diagnostics: withNextActions(result.diagnostics), ...geometryQuality };
  }
  if (result.parts.length === 0) {
    // No error diagnostic explains the empty result (the part-not-found and
    // no-shape paths are fatal above) — emit one so the failure is
    // self-explanatory instead of a bare exit 1.
    return {
      exitCode: 1, written: [],
      diagnostics: withNextActions([...result.diagnostics, emptyPartsSelectionDiagnostic(input)]),
    };
  }

  // Single `--part NAME -o file.stl` writes one file; everything else
  // (`--parts all`, repeated `--part`) writes `<outDir>/<fileSafeName>.stl`.
  const singleFile = result.parts.length === 1 && input.outFile !== undefined
    ? resolve(input.outFile)
    : undefined;

  const diagnostics: CompilerDiagnostic[] = [...result.diagnostics];
  const { written, failed } = await writeSelectedParts(result.parts, singleFile, input, diagnostics);
  if (failed) {
    return { exitCode: 1, written, diagnostics: withNextActions(diagnostics) };
  }
  const gateFailed = input.verify && written.some(w => !w.watertight);
  return { exitCode: gateFailed ? 1 : 0, written, diagnostics: withNextActions(diagnostics), ...geometryQuality };
}

function collectParts(value: string, prev: string[]): string[] {
  return [...prev, value];
}

const SUPPORTED_FORMATS = new Set<ExportFormat>([
  'stl', 'step', 'brep', 'dxf', '3mf', 'glb', 'asset-pack', 'obj', 'ply', 'usd', 'svg-drawing', 'pdf-drawing', 'urdf', 'srdf', 'sdf-gazebo', 'gcode', 'usd-isaac',
  'bom-csv', 'bom-json', 'bend-table',
]);

interface ExportCommandOpts extends QualityGateCliOpts {
  out: string; json?: boolean; part?: string[]; parts?: string; verify?: boolean;
  connectorManifest?: string; manifestPartId?: string; manifestFamily?: string;
  explode?: number; explodeMode?: string; balloons?: boolean; partsList?: boolean;
  sheet?: string; projection?: string; title?: string; revision?: string; material?: string;
  options?: string;
}

/** `--part` / `--parts all` branch: per-part STL export and its report. */
async function runPartMode(
  format: string,
  file: string,
  opts: ExportCommandOpts,
  qualityGate: ExportQualityGateInput,
): Promise<void> {
  if (format !== 'stl') {
    console.error('--part/--parts are only supported for stl exports.');
    process.exitCode = 2; return;
  }
  if (opts.parts !== undefined && opts.parts !== 'all') {
    console.error("--parts only accepts 'all'. Use repeated --part <name> for a subset.");
    process.exitCode = 2; return;
  }
  const r = await exportPartsScript({
    file,
    ...(opts.parts === 'all' ? {} : { parts: opts.part }),
    ...(opts.parts === 'all' ? { outDir: opts.out } : { outFile: opts.out }),
    verify: opts.verify !== false,
    qualityGate,
  });
  if (opts.json) {
    console.log(JSON.stringify({
      ok: r.exitCode === 0,
      parts: r.written,
      ...(r.geometryQuality !== undefined ? { geometryQuality: r.geometryQuality } : {}),
      diagnostics: r.diagnostics,
    }, null, 2));
  } else {
    if (r.diagnostics.length > 0) console.log(formatHuman(r.diagnostics));
    for (const w of r.written) {
      const gate = w.watertight ? 'watertight' : 'NOT watertight';
      console.log(`wrote ${w.name} -> ${w.path} (${w.triangleCount} tris, ${gate})`);
    }
    if (r.geometryQuality !== undefined) console.log(formatQualityGateLine(r.geometryQuality));
  }
  process.exitCode = r.exitCode;
}

/** `meshFiles` / `tableFiles` keys of the `--json` report, when files were written. */
function writtenFilesJson(r: ExportCliResult): Pick<ExportCliResult, 'meshFiles' | 'tableFiles'> {
  return {
    ...(r.meshFiles !== undefined ? { meshFiles: r.meshFiles } : {}),
    ...(r.tableFiles !== undefined ? { tableFiles: r.tableFiles } : {}),
  };
}

function printTableFiles(r: ExportCliResult): void {
  for (const t of r.tableFiles ?? []) console.log(`wrote table ${t}`);
}

/** Default branch: whole-script export and its report. */
async function runExportMode(
  format: string,
  file: string,
  opts: ExportCommandOpts,
  options: Record<string, unknown> | undefined,
  qualityGate: ExportQualityGateInput,
): Promise<void> {
  const r = await exportScript({
    file, format: format as ExportFormat, out: opts.out, qualityGate,
    ...(options === undefined ? {} : { options }),
    ...(opts.connectorManifest === undefined
      ? {}
      : {
          connectorManifest: opts.connectorManifest,
          manifestPartId: opts.manifestPartId,
          manifestFamily: opts.manifestFamily,
        }),
    ...(opts.verify === false ? { verify: false } : {}),
    explode: opts.explode,
    explodeMode: opts.explodeMode,
    balloons: opts.balloons,
    partsList: opts.partsList,
    sheet: opts.sheet,
    projection: opts.projection,
    title: opts.title,
    revision: opts.revision,
    material: opts.material,
  });
  if (opts.json) {
    console.log(JSON.stringify({
      ok: r.exitCode === 0,
      bytesWritten: r.bytesWritten,
      out: opts.out,
      ...writtenFilesJson(r),
      ...(r.drawingReport !== undefined ? { drawingReport: r.drawingReport } : {}),
      ...(r.gcodeStats !== undefined ? { gcodeStats: r.gcodeStats } : {}),
      ...(r.geometryQuality !== undefined ? { geometryQuality: r.geometryQuality } : {}),
      diagnostics: r.diagnostics,
    }, null, 2));
  } else {
    if (r.diagnostics.length > 0) console.log(formatHuman(r.diagnostics));
    if (r.geometryQuality !== undefined) console.log(formatQualityGateLine(r.geometryQuality));
    if (r.exitCode === 0) console.log(`Wrote ${r.bytesWritten} bytes to ${opts.out}`);
    printTableFiles(r);
    if (r.drawingReport !== undefined) {
      const kinds = Object.entries(r.drawingReport.byKind).map(([k, n]) => `${k} ${n}`).join(', ');
      console.log(`drawing: ${r.drawingReport.placed} annotation(s) placed, ${r.drawingReport.overlapped} overlapped (${kinds})`);
    }
    for (const m of r.meshFiles ?? []) console.log(`wrote ${format === 'dxf' ? 'part' : 'mesh'} ${m}`);
  }
  process.exitCode = r.exitCode;
}

export function exportCommand(): Command {
  const cmd = addQualityGateOptions(new Command('export'))
    .description('Export a .kcad.ts script to STL, STEP, native BREP, DXF, 3MF, GLB, OBJ, PLY, USD, an SVG or PDF engineering-drawing sheet, a bill of materials, or tube bend tables')
    .argument('<format>', 'stl | step | brep | dxf | 3mf | glb | asset-pack | obj | ply | usd | svg-drawing | pdf-drawing | urdf | srdf | sdf-gazebo | usd-isaac | bom-csv | bom-json | bend-table')
    .argument('<file>', 'path to .kcad.ts script')
    .requiredOption('-o, --out <path>', 'output file path (output directory for bend-table, --parts all and repeated --part)')
    .option('--part <name>', 'export a single named assembly part (STL only); repeat for a subset (-o is then a directory)', collectParts, [] as string[])
    .option('--parts <all>', "export every assembly part as <out-dir>/<part>.stl (value must be 'all')")
    .option('--connector-manifest <path>', 'write numeric authored connector manifest beside a STEP export')
    .option('--manifest-part-id <id>', 'catalog part id for --connector-manifest')
    .option('--manifest-family <family>', 'catalog family for --connector-manifest')
    .option('--no-verify', 'skip the watertight verify gate after STL/STEP export')
    .option('--sheet <size>', 'pdf-drawing: a4 | a3 (default) | a2 | a1 | a0 | ansi-a … ansi-e | auto | auto-ansi')
    .option('--projection <angle>', "pdf-drawing: 'third' (default) or 'first' angle projection")
    .option('--title <text>', 'pdf-drawing: title-block title (default: the script name)')
    .option('--revision <rev>', 'pdf-drawing: title-block revision')
    .option('--material <name>', 'pdf-drawing: title-block material')
    .option('--explode <factor>', 'svg-drawing: explode the isometric cell by this factor', (v) => Number(v))
    .option('--explode-mode <mode>', "svg-drawing: 'mate-axis' (default) or 'radial'")
    .option('--balloons', 'svg-drawing: item balloons numbered from the BOM', false)
    .option('--parts-list', 'svg-drawing: parts-list table (item, name, qty, material) above the title block', false)
    .option('--options <json>', 'per-format options as a JSON object, e.g. \'{"autoAnnotate":true}\' for svg-drawing or \'{"encoding":"ascii","colors":"face"}\' for ply')
    .option('--json', 'emit diagnostics as JSON')
    .action(async (format: string, file: string, opts: ExportCommandOpts) => {
      if (!SUPPORTED_FORMATS.has(format as ExportFormat)) {
        console.error(`Unsupported format: ${format}. Use one of ${[...SUPPORTED_FORMATS].join(', ')}.`);
        process.exitCode = 2; return;
      }
      const manifestError = manifestOptionError({
        format: format as ExportFormat,
        connectorManifest: opts.connectorManifest,
        manifestPartId: opts.manifestPartId,
        manifestFamily: opts.manifestFamily,
      });
      if (manifestError !== undefined) {
        console.error(manifestError);
        process.exitCode = 2; return;
      }
      const gate = parseQualityGateFlags(opts);
      if (!gate.ok) {
        console.error(gate.error);
        process.exitCode = 2; return;
      }
      const partMode = (opts.part?.length ?? 0) > 0 || opts.parts !== undefined;
      if (partMode) {
        return runPartMode(format, file, opts, gate.gate);
      }
      const parsedOptions = parseExportOptionsFlag(opts.options, format);
      if (!parsedOptions.ok) {
        console.error(parsedOptions.error);
        process.exitCode = 2; return;
      }
      return runExportMode(format, file, opts, parsedOptions.options, gate.gate);
    });
  return cmd;
}
