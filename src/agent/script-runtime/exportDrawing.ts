// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { validateDrawingReviewOptions } from '../../shared/intent/drawingReview';
import { runScript } from '../../composition/runScript';
import { renderSvgDrawing, type SvgDrawingOptions } from '../../kernel/backends/occt/exportSvgDrawing';
import { applyDraftingProfile } from '../../kernel/backends/occt/draftingReview';
import { explodedPoses, applyExplodedOffsets, parseExplodeInput } from '../../modeling/runtime/explodedPoses';
import { computeBom } from './bom';
import type { Assembly } from '../../modeling/capture/assembly';
import { declaredDrawingAnnotation } from '../../kernel/backends/occt/viewerDimensions/drawingAnnotation';
import { collectDrawingDeclarations } from '../../modeling/runtime/drawingDeclarations';
import { drawingPartsForBackend, releaseDrawingParts, sceneToWorldFrameParts, type WorldFramePart } from '../../kernel/backends/occt/sceneToWorldFrame';
import { isSceneBackend } from '../../kernel/backends/sceneBackend';
import type { ShapeBackend } from '../../kernel/backends/backend';
import type { CompilerDiagnostic } from '../../shared/diagnostics/diagnostic';
import { HINT_TEMPLATES, NEXT_ACTIONS } from '../../shared/diagnostics/registry';
import { looksLikeBuilding, renderArchitecturalPlan } from '../../kernel/backends/occt/drawingArchitectural';

import { svgSheetsToPdf } from '../../kernel/export/pdf/svgSheetToPdf';
import { KERNELCAD_NAME, attributionGenerator } from '../../shared/links/attribution';

import type { ExportInput, ExportResult, PdfDrawingOptions } from './export';
import { readPdfPageVectors } from '../drawing/pdfVectors';
import {
  attachDrawingPdfReadback,
  extractDrawingDimensionLabels,
  readDrawingSvgPageSize,
  runDrawingVisualQa,
  validateDrawingVisualQaOptions,
} from '../../kernel/backends/occt/drawingVisualQa';
import type { DrawingSheetSize } from '../../kernel/backends/occt/drawingLayout';

type ScriptRun = Awaited<ReturnType<typeof runScript>>;

/** svg-drawing entry path: engineering-drawing sheet rendering, including
 *  exploded views, BOM balloons / parts-list and GD&T declarations. */
export async function exportSvgDrawing(
  input: ExportInput,
  fileName: string,
  lowered: ShapeBackend,
  targetId: string,
  run: ScriptRun,
  diagnostics: CompilerDiagnostic[],
  featureCount: number,
): Promise<ExportResult> {
  let opts =
    (input.options as SvgDrawingOptions | undefined) ??
    { format: 'svg-drawing' as const };
  if (opts.pdfSheet === true) {
    const pdf: PdfDrawingOptions = { ...opts, format: 'pdf-drawing', ...definedOnly({
      title: opts.titleBlock?.title, partName: opts.titleBlock?.partName,
      material: opts.titleBlock?.material, revision: opts.titleBlock?.revision,
    }) };
    const assemblies = run.session.assemblies as Map<string, Assembly>;
    const resolved = resolvePdfTargetMetadata(pdf, assemblies, targetId);
    opts = pdfSheetOptions(resolved.pdf, resolved.material);
  }
  return renderDrawingSheet(opts, fileName, lowered, targetId, run, diagnostics, featureCount);
}

/**
 * pdf-drawing entry path: the same sheet the svg-drawing path renders — one
 * source of truth for views, dimensions and GD&T — on a standard sheet with
 * the full title block, transcribed into a vector PDF.
 */
export async function exportPdfDrawing(
  input: ExportInput,
  fileName: string,
  lowered: ShapeBackend,
  targetId: string,
  run: ScriptRun,
  diagnostics: CompilerDiagnostic[],
  featureCount: number,
): Promise<ExportResult> {
  const pdf = (input.options as PdfDrawingOptions | undefined) ?? { format: 'pdf-drawing' as const };
  const architectural = pdf.style === 'architectural';
  const assemblies = run.session.assemblies as Map<string, Assembly>;
  const resolved = resolvePdfTargetMetadata(pdf, assemblies, targetId);
  const svgOpts = pdfSheetOptions(resolved.pdf, resolved.material);
  const sheet = await renderDrawingSheet(svgOpts, fileName, lowered, targetId, run, diagnostics, featureCount);
  if (sheet.bytes.length === 0) return sheet;
  const svg = new TextDecoder().decode(sheet.bytes);
  const modelName = svgOpts.modelName ?? drawingModelName(fileName);
  const bytes = svgSheetsToPdf([svg], {
    title: resolved.pdf.title ?? modelName,
    subject: `${architectural ? 'Architectural floor plan' : 'Engineering drawing'}: ${resolved.pdf.partName ?? modelName}`,
    creator: `${KERNELCAD_NAME} pdf-drawing export`,
    producer: attributionGenerator(),
  });
  if (!svgOpts.visualQa || !sheet.drawingReport?.visualQa) return { ...sheet, bytes };
  try {
    const page = await readPdfPageVectors(bytes);
    const expectedSize = readDrawingSvgPageSize(svg);
    if (!expectedSize) throw new Error('The analyzed SVG sheet has no readable page extent.');
    const visualQa = attachDrawingPdfReadback(sheet.drawingReport.visualQa, {
      pageCount: page.pageCount,
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      expectedWidthMm: expectedSize.width,
      expectedHeightMm: expectedSize.height,
      vectorPathCount: page.paths.length,
      imageCount: page.imageCount,
      text: page.texts.map(row => row.text),
      requestedViews: svgOpts.views,
      dimensionLabels: extractDrawingDimensionLabels(svg),
    });
    return { ...sheet, bytes, drawingReport: { ...sheet.drawingReport, visualQa } };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const previous = sheet.drawingReport.visualQa;
    const visualQa = {
      ...previous,
      status: 'incomplete' as const,
      issues: [...previous.issues, {
        code: 'pdf-readback-failed' as const,
        severity: 'error' as const,
        message: `The exported PDF could not be read back: ${message}`,
        action: 'Re-export and inspect the PDF bytes and the corresponding SVG sheet.',
      }],
      pdf: { status: 'incomplete' as const, pageCount: 0, widthMm: 0, heightMm: 0, vectorPathCount: 0, imageCount: 0, missingText: [] },
    };
    return { ...sheet, bytes, drawingReport: { ...sheet.drawingReport, visualQa } };
  }
}

/** Drop the keys whose value is undefined (exact optional properties). */
function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** The svg-drawing options that render a pdf-drawing sheet: standard sheet
 *  (default A3), full title block, today's date, overall dimensions unless the
 *  author dimensions the sheet. */
function pdfSheetOptions(pdf: PdfDrawingOptions, material: string | undefined): SvgDrawingOptions {
  pdf = applyDraftingProfile(pdf);
  const authored = (pdf.annotations ?? []).length > 0;
  return {
    format: 'svg-drawing',
    sheet: pdf.sheet ?? 'a3',
    projection: pdf.projection ?? 'third',
    date: pdf.date ?? new Date().toISOString().slice(0, 10),
    titleBlock: definedOnly({ title: pdf.title, partName: pdf.partName, material, revision: pdf.revision }),
    ...definedOnly({
      modelName: pdf.modelName,
      views: pdf.views,
      hiddenLines: pdf.hiddenLines,
      scale: pdf.scale,
      draftingProfile: pdf.draftingProfile,
      annotationOverrides: pdf.annotationOverrides,
      layoutRepair: pdf.layoutRepair,
      reviewPlans: pdf.reviewPlans,
      decisionResolutions: pdf.decisionResolutions,
      requireCompleteReview: pdf.requireCompleteReview,
      visualQa: pdf.visualQa,
      annotations: pdf.annotations,
      placedAnnotations: pdf.placedAnnotations,
      sections: pdf.sections,
      exploded: pdf.exploded as SvgDrawingOptions['exploded'],
      balloons: pdf.balloons,
      partsList: pdf.partsList,
      style: pdf.style,
      plan: pdf.plan,
      zoneGrid: pdf.zoneGrid,
    }),
    autoAnnotate: pdf.autoAnnotate ?? (authored ? false : { include: ['overall', 'holes'] }),
  };
}

/** Model name for the title block: the script file name without `.kcad.ts`. */
function drawingModelName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? fileName;
  return baseName.replace(/(\.kcad)?\.ts$/, '');
}

/** Resolve default title-block metadata for a PDF/sheet export. When
 *  `targetId` identifies a specific assembly part (e.g. per-part order-pack
 *  drawings or `feature_id` exports), fall back to that part's name and
 *  declared material instead of generic file-name / empty-material defaults. */
function resolvePdfTargetMetadata(
  pdf: PdfDrawingOptions,
  assemblies: Map<string, Assembly>,
  targetId: string,
): { pdf: PdfDrawingOptions; material: string | undefined } {
  for (const arm of assemblies.values()) {
    const matched = arm.__parts().find(p => p.originalShape.id === targetId);
    if (matched !== undefined) {
      return {
        pdf: {
          ...pdf,
          ...(pdf.title === undefined ? { title: matched.name } : {}),
          ...(pdf.partName === undefined ? { partName: matched.name } : {}),
          ...(pdf.modelName === undefined ? { modelName: matched.name } : {}),
        },
        material: pdf.material ?? matched.material,
      };
    }
  }
  const arm = firstAssemblyOrUndefined(assemblies);
  return {
    pdf: assemblyDrawingDefaults(pdf, arm),
    material: pdf.material ?? assemblyMaterialSummary(arm),
  };
}

/** Fill whole-assembly title fields from the assembly name without replacing authored values. */
function assemblyDrawingDefaults(pdf: PdfDrawingOptions, arm: Assembly | undefined): PdfDrawingOptions {
  if (arm === undefined) return pdf;
  return {
    ...pdf,
    ...(pdf.title === undefined ? { title: arm.name } : {}),
    ...(pdf.partName === undefined ? { partName: arm.name } : {}),
    ...(pdf.modelName === undefined ? { modelName: arm.name } : {}),
  };
}

/** The shared material when every part declares the same one; otherwise state that the assembly mixes materials. */
function assemblyMaterialSummary(arm: Assembly | undefined): string | undefined {
  if (arm === undefined) return undefined;
  const names = new Set(arm.__parts().map(p => p.material));
  if (names.size === 1) {
    const [only] = names;
    return only;
  }
  return [...names].some(name => name !== undefined) ? 'Multiple materials' : undefined;
}

async function renderDrawingSheet(
  opts: SvgDrawingOptions,
  fileName: string,
  lowered: ShapeBackend,
  targetId: string,
  run: ScriptRun,
  diagnostics: CompilerDiagnostic[],
  featureCount: number,
): Promise<ExportResult> {
  const visualQaOptions = validateDrawingVisualQaOptions(opts.visualQa);
  if (visualQaOptions && opts.layoutRepair === true) {
    throw new Error('Drawing options conflict: use visualQa.autoRepair; do not combine it with legacy layoutRepair.');
  }
  // Never run two independent repair loops. A visual QA request takes
  // precedence over auto-sheet legacy repair, even when layoutRepair was not
  // explicitly supplied (auto sheets used to enable it by default).
  const effectiveOpts = visualQaOptions ? { ...opts, layoutRepair: false } : opts;
  const initial = await renderDrawingSheetOnce(effectiveOpts, fileName, lowered, targetId, run, diagnostics, featureCount);
  if (!visualQaOptions || initial.bytes.length === 0) return initial;
  if (opts.style === 'architectural') {
    const report = {
      status: 'incomplete' as const,
      source: 'exported-svg' as const,
      checks: [{ id: 'drawing-style', status: 'unsupported' as const, message: 'Visual QA currently covers mechanical orthographic sheets.' }],
      issues: [{
        code: 'unsupported-drawing-style' as const,
        severity: 'error' as const,
        message: 'Visual QA does not yet analyze architectural floor-plan sheets.',
        action: 'Run visual QA on a mechanical drawing sheet.',
      }],
      attempts: [], attemptCount: 0, repaired: false,
      limitations: ['Architectural floor-plan geometry and room annotations are outside this QA pass.'],
    };
    return { ...initial, drawingReport: { ...(initial.drawingReport ?? emptyDrawingReport()), visualQa: report } };
  }
  const defaultSheet: DrawingSheetSize = opts.sheet && opts.sheet !== 'auto' && opts.sheet !== 'auto-ansi'
    ? opts.sheet
    : opts.sheet === 'auto-ansi' ? 'ansi-a' : opts.titleBlock ? 'a3' : 'a4';
  const result = await runDrawingVisualQa({
    initial,
    options: visualQaOptions,
    requestedViews: opts.views,
    defaultSheet,
    readSvg: artifact => new TextDecoder().decode(artifact.bytes),
    readReport: artifact => artifact.drawingReport,
    render: sheet => renderDrawingSheetOnce({ ...effectiveOpts, sheet }, fileName, lowered, targetId, run, diagnostics, featureCount),
    renderWithAnnotationOffsets: (sheet, increments) => {
      const annotationOverrides = { ...opts.annotationOverrides };
      for (const [id, delta] of Object.entries(increments)) {
        annotationOverrides[id] = {
          ...opts.annotationOverrides?.[id],
          offset: (opts.annotationOverrides?.[id]?.offset ?? 0) + delta,
        };
      }
      return renderDrawingSheetOnce({ ...effectiveOpts, sheet, annotationOverrides }, fileName, lowered, targetId, run, diagnostics, featureCount);
    },
  });
  const report = result.artifact.drawingReport ?? emptyDrawingReport();
  return { ...result.artifact, drawingReport: { ...report, visualQa: result.report } };
}

function emptyDrawingReport(): NonNullable<ExportResult['drawingReport']> {
  return { placed: 0, overlapped: 0, byKind: {}, datums: [], annotations: [] };
}

async function renderDrawingSheetOnce(
  opts: SvgDrawingOptions,
  fileName: string,
  lowered: ShapeBackend,
  targetId: string,
  run: ScriptRun,
  diagnostics: CompilerDiagnostic[],
  featureCount: number,
): Promise<ExportResult> {
  const modelName = opts.modelName ?? drawingModelName(fileName);
  const drawingParts = drawingPartsForBackend(lowered);
  let explodedParts: readonly WorldFramePart[] | undefined;
  try {
    const styleError = drawingStyleError(opts.style);
    if (styleError !== undefined) return { bytes: new Uint8Array(), featureCount, diagnostics: [...diagnostics, styleError] };
    const captured = collectDrawingDeclarations(run.records, targetId);
    if (opts.style === 'architectural') {
      validateArchitecturalReview(opts, captured);
      const plan = renderArchitecturalPlan(drawingParts, {
        ...definedOnly({
          sheet: opts.sheet,
          title: opts.titleBlock?.title,
          revision: opts.titleBlock?.revision,
          date: opts.date,
          plan: opts.plan,
        }),
        modelName,
      });
      return { bytes: plan.bytes, featureCount, diagnostics };
    }
    const styleHint = architecturalStyleHint(opts.style, drawingParts);
    const assemblies = run.session.assemblies as Map<string, Assembly>;
    const arm = firstAssemblyOrUndefined(assemblies);

    const exploded = await resolveExplodedParts(opts.exploded, lowered, arm, diagnostics, featureCount);
    if ('result' in exploded) return exploded.result;
    explodedParts = exploded.parts;

    const bom = await resolveDrawingBom(
      opts.balloons === true || opts.partsList === true, arm, run,
    );
    if ('result' in bom) return bom.result;

    // GD&T declared on the feature graph (shape.datum / shape.tolerance) for
    // this target or anything feeding it.
    const declarations = mergeDrawingDeclarations(opts, captured);
    const annotations = effectiveAnnotations(opts, captured, drawingParts);
    const rendered = renderSvgDrawing(drawingParts, {
      ...opts,
      ...(annotations !== undefined ? { annotations } : {}),
      modelName,
      declarations,
      ...(exploded.parts !== undefined ? { explodedParts: exploded.parts } : {}),
      ...(bom.rows !== undefined ? { bomRows: bom.rows } : {}),
    });
    return {
      bytes: rendered.bytes,
      featureCount,
      diagnostics: [
        ...diagnostics, ...exploded.diagnostics, ...bom.diagnostics, ...rendered.diagnostics,
        ...(styleHint === undefined ? [] : [styleHint]),
      ],
      ...(rendered.report === undefined ? {} : { drawingReport: rendered.report }),
    };
  } finally {
    releaseDrawingParts(drawingParts);
    // Second clone set. `releaseDrawingParts` skips a shape that is the caller's solid.
    if (explodedParts !== undefined) releaseDrawingParts(explodedParts);
  }
}

function validateArchitecturalReview(opts: SvgDrawingOptions, captured: ReturnType<typeof collectDrawingDeclarations>): void {
  validateDrawingReviewOptions(opts, [...(captured.reviewPlans ?? []), ...(opts.declarations?.reviewPlans ?? [])]);
}

function drawingStyleError(style: unknown): CompilerDiagnostic | undefined {
  if (style === undefined || style === 'mechanical' || style === 'architectural') return undefined;
  return {
    target: 'export-occt',
    code: 'cli.invalid-args',
    severity: 'error',
    message: `drawing options.style must be 'mechanical' or 'architectural'; got ${JSON.stringify(style)}.`,
    hint: "Pass options.style: 'architectural' for a floor plan, or omit it for the mechanical part sheet.",
    nextAction: NEXT_ACTIONS['cli.invalid-args'],
  };
}

/** A building-sized model drawn with the default mechanical sheet gets part
 *  annotations (datums, flatness, ISO 2768) that mean nothing on a floor
 *  plan: suggest the architectural style. Explicit `'mechanical'` is quiet. */
function architecturalStyleHint(style: SvgDrawingOptions['style'], parts: readonly WorldFramePart[]): CompilerDiagnostic | undefined {
  if (style !== undefined) return undefined;
  const boxes = parts.map(p => p.shape.boundingBox());
  const bbox = {
    min: [0, 1, 2].map(k => Math.min(...boxes.map(b => b.min[k]))),
    max: [0, 1, 2].map(k => Math.max(...boxes.map(b => b.max[k]))),
  };
  if (!looksLikeBuilding(bbox)) return undefined;
  const size = [0, 1, 2].map(k => Math.round(bbox.max[k] - bbox.min[k])).join(' × ');
  return {
    target: 'export-occt',
    code: 'drawing.style.architectural-suggested',
    severity: 'warn',
    message: `The model is building-sized (${size} mm), but the sheet uses the mechanical part style (datums, flatness, ISO 2768).`,
    hint: HINT_TEMPLATES['drawing.style.architectural-suggested'].template,
    nextAction: NEXT_ACTIONS['drawing.style.architectural-suggested'],
  };
}

function firstAssemblyOrUndefined(assemblies: Map<string, Assembly>): Assembly | undefined {
  return assemblies.size > 0 ? assemblies.values().next().value as Assembly | undefined : undefined;
}

/** Authored export-option annotations win; declared dimensions are not
 *  merged on top of them. Dimensions placed on the sheet are appended
 *  either way, and do not by themselves turn automatic annotation off.
 *  Declared ones resolve like the viewer's (see `declaredDrawingAnnotation`). */
export function drawingAnnotationsForSheet<T>(input: {
  authored: readonly T[] | undefined;
  declared: readonly T[];
  placed: readonly T[] | undefined;
}): readonly T[] | undefined {
  const hasAuthored = (input.authored ?? []).length > 0;
  const base = hasAuthored ? input.authored : (input.declared.length > 0 ? input.declared : input.authored);
  const extra = input.placed ?? [];
  if (extra.length === 0) return base;
  return [...(base ?? []), ...extra];
}

function effectiveAnnotations(
  opts: SvgDrawingOptions,
  captured: ReturnType<typeof collectDrawingDeclarations>,
  parts: readonly WorldFramePart[],
): SvgDrawingOptions['annotations'] {
  const hasAuthored = (opts.annotations ?? []).length > 0;
  const declared = hasAuthored || captured.dimensions.length === 0
    ? []
    : captured.dimensions.map((d, i) => declaredDrawingAnnotation(parts, d, i));
  return drawingAnnotationsForSheet({ authored: opts.annotations, declared, placed: opts.placedAnnotations });
}

function mergeDrawingDeclarations(
  opts: SvgDrawingOptions,
  captured: ReturnType<typeof collectDrawingDeclarations>,
): ReturnType<typeof collectDrawingDeclarations> {
  return {
    datums: [...(opts.declarations?.datums ?? []), ...captured.datums],
    tolerances: [...(opts.declarations?.tolerances ?? []), ...captured.tolerances],
    dimensions: [...(opts.declarations?.dimensions ?? []), ...captured.dimensions],
    reviewPlans: [...(opts.declarations?.reviewPlans ?? []), ...(captured.reviewPlans ?? [])],
  };
}

/** Resolve `options.exploded` into world-frame exploded parts. Returns an
 *  error result when the input is malformed or there is no assembly, else the
 *  exploded parts (or `parts: undefined` when no explode was requested). */
export async function resolveExplodedParts(
  explodeRaw: { factor: number; mode?: 'radial' | 'mate-axis' } | undefined,
  lowered: ShapeBackend,
  arm: Assembly | undefined,
  diagnostics: CompilerDiagnostic[],
  featureCount: number,
): Promise<
  | { result: ExportResult }
  | { parts: WorldFramePart[] | undefined; diagnostics: CompilerDiagnostic[] }
> {
  const drawingDiagnostics: CompilerDiagnostic[] = [];
  if (explodeRaw === undefined) return { parts: undefined, diagnostics: drawingDiagnostics };
  const parsed = parseExplodeInput({ factor: explodeRaw.factor, mode: explodeRaw.mode });
  if (!parsed.ok) {
    drawingDiagnostics.push({
      target: 'export-occt',
      code: 'cli.invalid-args',
      severity: 'error',
      message: `svg-drawing exploded: ${parsed.message}`,
      hint: "Pass options.exploded as { factor: number, mode?: 'radial'|'mate-axis' }.",
      nextAction: NEXT_ACTIONS['cli.invalid-args'],
    });
    return { result: { bytes: new Uint8Array(), featureCount, diagnostics: [...diagnostics, ...drawingDiagnostics] } };
  }
  if (!isSceneBackend(lowered) || arm === undefined) {
    drawingDiagnostics.push({
      target: 'export-occt',
      code: 'render.explode.no-assembly',
      severity: 'error',
      message: 'svg-drawing exploded view requires the script to return assembly.model() or assembly.solvedModel().',
      hint: 'Wrap the bodies in assembly().part(...) and return arm.model(), then re-export.',
      nextAction: NEXT_ACTIONS['render.explode.no-assembly'],
    });
    return { result: { bytes: new Uint8Array(), featureCount, diagnostics: [...diagnostics, ...drawingDiagnostics] } };
  }
  const poses = await explodedPoses(arm, parsed.value, lowered);
  return {
    parts: sceneToWorldFrameParts(applyExplodedOffsets(lowered, poses.offsets)),
    diagnostics: drawingDiagnostics,
  };
}

/** Resolve the parts-list / balloon BOM rows when requested. A missing
 *  assembly is a warning diagnostic (not a hard error). */
export async function resolveDrawingBom(
  wanted: boolean,
  arm: Assembly | undefined,
  run: Awaited<ReturnType<typeof runScript>>,
): Promise<
  | { result: ExportResult }
  | { rows: import('../../kernel/backends/occt/drawingExplode').DrawingBomRow[] | undefined; diagnostics: CompilerDiagnostic[] }
> {
  if (!wanted) return { rows: undefined, diagnostics: [] };
  if (arm === undefined) {
    return {
      rows: undefined,
      diagnostics: [{
        target: 'export-occt',
        code: 'drawing.balloons.bom-unavailable',
        severity: 'warn',
        message: 'svg-drawing balloons/partsList requested but the script has no assembly to extract a BOM from.',
        hint: 'Return assembly.model() with named parts, or omit balloons/partsList.',
        nextAction: NEXT_ACTIONS['drawing.balloons.bom-unavailable'],
      }],
    };
  }
  const bom = await computeBom(arm, run.session);
  return { rows: bom.rows, diagnostics: bom.diagnostics };
}
