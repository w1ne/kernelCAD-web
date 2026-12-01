// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { Assembly, AssemblyPartStored } from '../capture/assembly';
import { partBackend } from './partBackend';
import { isMeshBackend } from '../../kernel/backends/meshBackend';
import type { ShapeBackend } from '../../kernel/backends/backend';
import type { FeatureId, Vec3 } from '../../shared/intent/types';
import type { DiagnosticCode } from '../../shared/diagnostics/registry';
import { Transform } from '../../shared/runtime/se3';
import { parseConnectorRef } from './mate';
import { solveMates } from './solver';
import {
  IDENTITY,
  boxInPartFrame,
  distanceOutsideExpandedBbox,
  fastenedNeighbours,
  formatPoint,
  nearestSupportedOrigin,
  transformBbox,
  type NearestSupport,
  type SupportBox,
} from './connectorSupport';
import { bearingProjectionSamples, closestSamples, minBearingAxialGapMm } from './revoluteBearingSamples';

type Bbox = { min: Vec3; max: Vec3 };

/**
 * Mechanical-plausibility review attaches one of five `assembly.mechanical.*`
 * codes per diagnostic. Each code is registered in the central
 * `DIAGNOSTIC_REGISTRY` (`src/shared/diagnostics/registry/`) so the
 * `code` literal here is a single-element `Extract` of `DiagnosticCode` —
 * the type system enforces that any new mechanical-plausibility code goes
 * through the registry first.
 *
 * Per-code interfaces retain their own structured payload fields
 * (`partName`, `componentCount`, etc.) because the consumers
 * (`inspectAssembly`, `reviewCad`, `mechanismFitness`) need that richer
 * shape — those are downstream of the code itself.
 */
export type MechanicalPlausibilityDiagnostic =
  | PartDisconnectedDiagnostic
  | ConnectorNotInSolidDiagnostic
  | RevoluteUnsupportedDiagnostic
  | RevoluteContactMissingDiagnostic
  | MateContactMissingDiagnostic
  | FixedJointContactMissingDiagnostic;

export interface PartDisconnectedDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.part-disconnected'>;
  readonly severity: 'warning';
  readonly message: string;
  readonly hint: string;
  readonly partName: string;
  readonly componentCount: number;
  readonly largestComponentTriangleCount: number;
  readonly maxComponentGapMm: number;
  readonly bbox: Bbox;
}

export interface ConnectorNotInSolidDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.connector-not-in-solid'>;
  readonly severity: 'error';
  readonly message: string;
  readonly hint: string;
  readonly mateName: string;
  readonly partName: string;
  readonly connectorName: string;
  readonly connectorRef: string;
  readonly distanceMm: number;
  /** Support tolerance (mm) the bounding boxes were grown by. */
  readonly toleranceMm: number;
  /** Nearest supported origin on the mate axis, part-local; absent when the axis misses every support box. */
  readonly nearestSupportedOrigin?: Vec3;
  readonly bbox: Bbox;
}

export interface MateContactMissingDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.mate-contact-missing'>;
  readonly severity: 'error';
  readonly message: string;
  readonly hint: string;
  readonly mateName: string;
  readonly partAName: string;
  readonly partBName: string;
  readonly connectorARef: string;
  readonly connectorBRef: string;
  readonly contactAreaMm2: number;
  readonly gapMm: number;
  readonly worldBboxA: Bbox;
  readonly worldBboxB: Bbox;
}

export interface FixedJointContactMissingDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.fixed-contact-missing'>;
  readonly severity: 'error';
  readonly message: string;
  readonly hint: string;
  readonly jointName: string;
  readonly partAName: string;
  readonly partBName: string;
  readonly contactAreaMm2: number;
  readonly gapMm: number;
  readonly worldBboxA: Bbox;
  readonly worldBboxB: Bbox;
}

export interface RevoluteUnsupportedDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.revolute-unsupported'>;
  readonly severity: 'error';
  readonly message: string;
  readonly hint: string;
  readonly mateName: string;
  readonly partName: string;
  readonly connectorName: string;
  readonly connectorRef: string;
  readonly distanceMm: number;
  /** Support tolerance (mm) the bounding boxes were grown by. */
  readonly toleranceMm: number;
  /** Nearest supported origin on the mate axis, part-local; absent when the axis misses every support box. */
  readonly nearestSupportedOrigin?: Vec3;
  readonly bbox: Bbox;
}

export interface RevoluteContactMissingDiagnostic {
  readonly code: Extract<DiagnosticCode, 'assembly.mechanical.revolute-contact-missing'>;
  readonly severity: 'error';
  readonly message: string;
  readonly hint: string;
  readonly mateName: string;
  readonly partAName: string;
  readonly partBName: string;
  readonly connectorARef: string;
  readonly connectorBRef: string;
  readonly axialGapMm: number;
}

export interface MechanicalPlausibilityResult {
  readonly diagnostics: readonly MechanicalPlausibilityDiagnostic[];
  readonly checkedMateConnectorCount: number;
  readonly checkedFastenedMateContactCount: number;
}

const CONNECTOR_SOLID_TOL_MM = 6;
const REVOLUTE_SUPPORT_TOL_MM = 1;
const REVOLUTE_BEARING_AXIAL_GAP_TOL_MM = 3;
const FASTENED_CONTACT_GAP_TOL_MM = 0.5;
const MIN_FASTENED_CONTACT_AREA_MM2 = 0.25;
// Treat visible/mechanical clearance gaps inside a single named part as
// disconnected. The remaining tolerance is only for mesh/OCCT numeric noise;
// separate hardware with a 0.2-0.5 mm running clearance must be modeled as
// its own part/mate, not hidden inside one part as "connected" geometry.
const DISCONNECTED_COMPONENT_GAP_TOL_MM = 0.05;
const MAX_COMPONENTS_FOR_EXACT_CLUSTERING = 1000;
const MAX_VERTICES_FOR_EXACT_CLUSTERING = 50_000;

/**
 * Only the mate-connector-in-solid rule of {@link reviewMechanicalPlausibility}
 * (same code, same tolerance, same `error` severity), for the publish gate
 * (`evaluate_script`): a gate must not pass what review flags as an error.
 * Costs one local bounding box per mated part (the lowered BREPs are cached),
 * no meshing.
 */
export async function connectorsInSolidDiagnostics(arm: Assembly): Promise<ConnectorNotInSolidDiagnostic[]> {
  const partsByName = new Map(arm.__parts().map((part) => [part.name, part]));
  const boundsByPartName = new Map<string, Bbox>();
  const localBoundsFor = async (partName: string): Promise<Bbox | undefined> => {
    const part = partsByName.get(partName);
    if (part === undefined) return undefined;
    let bbox = boundsByPartName.get(part.name);
    if (bbox === undefined) {
      bbox = (await partBackend(arm, part.originalShape)).boundingBox();
      boundsByPartName.set(part.name, bbox);
    }
    return bbox;
  };
  let posesPromise: Promise<ReadonlyMap<string, Transform> | undefined> | undefined;
  const restPoses = () => (posesPromise ??= solveMates(arm).then((r) => r.poses, () => undefined));
  const context: SupportContext = { arm, partsByName, localBoundsFor, restPoses };
  const diagnostics: MechanicalPlausibilityDiagnostic[] = [];
  for (const mate of arm.__mates()) await checkMateConnectorsInSolid(context, mate, diagnostics);
  return diagnostics.filter((d): d is ConnectorNotInSolidDiagnostic => d.code === 'assembly.mechanical.connector-not-in-solid');
}

export async function reviewMechanicalPlausibility(
  arm: Assembly,
): Promise<MechanicalPlausibilityResult> {
  const diagnostics: MechanicalPlausibilityDiagnostic[] = [];
  const partsByName = new Map(arm.__parts().map((part) => [part.name, part]));
  const partNameById = new Map(arm.__parts().map((part) => [part.id, part.name]));
  const boundsByPartName = new Map<string, Bbox>();
  const backendByPartName = new Map<string, ShapeBackend>();
  const solved = await solveMates(arm);
  const worldBoundsByPartName = new Map<string, Bbox>();

  const localBoundsFor = async (partName: string): Promise<Bbox | undefined> => {
    const part = partsByName.get(partName);
    if (part === undefined) return undefined;
    let bbox = boundsByPartName.get(part.name);
    if (bbox === undefined) {
      bbox = (await partBackend(arm, part.originalShape)).boundingBox();
      boundsByPartName.set(part.name, bbox);
    }
    return bbox;
  };

  const backendFor = async (partName: string): Promise<ShapeBackend | undefined> => {
    const part = partsByName.get(partName);
    if (part === undefined) return undefined;
    let backend = backendByPartName.get(part.name);
    if (backend === undefined) {
      backend = await partBackend(arm, part.originalShape);
      backendByPartName.set(part.name, backend);
    }
    return backend;
  };

  const worldBoundsFor = async (partName: string): Promise<Bbox | undefined> => {
    let bbox = worldBoundsByPartName.get(partName);
    if (bbox !== undefined) return bbox;
    const local = await localBoundsFor(partName);
    if (local === undefined) return undefined;
    const transform = solved.poses.get(partName) ?? Transform.identity();
    bbox = transformBbox(local, transform);
    worldBoundsByPartName.set(partName, bbox);
    return bbox;
  };

  const context: PlausibilityContext = {
    arm,
    restPoses: async () => solved.poses,
    partsByName,
    partNameById,
    solved,
    localBoundsFor,
    backendFor,
    worldBoundsFor,
  };

  await collectDisconnectedPartDiagnostics(context, diagnostics);
  await collectFixedJointDiagnostics(context, diagnostics);
  const { checkedMateConnectorCount, checkedFastenedMateContactCount } =
    await collectMateDiagnostics(context, diagnostics);

  return { diagnostics, checkedMateConnectorCount, checkedFastenedMateContactCount };
}

/** What the connector-support rules need: part bounds and, for fastened
 *  neighbours, the rest pose of every part. */
interface SupportContext {
  readonly arm: Assembly;
  readonly partsByName: ReadonlyMap<string, AssemblyPartStored>;
  readonly localBoundsFor: (partName: string) => Promise<Bbox | undefined>;
  readonly restPoses: () => Promise<ReadonlyMap<string, Transform> | undefined>;
}

interface PlausibilityContext extends SupportContext {
  readonly arm: Assembly;
  readonly partsByName: ReadonlyMap<string, AssemblyPartStored>;
  readonly partNameById: ReadonlyMap<FeatureId, string>;
  readonly solved: Awaited<ReturnType<typeof solveMates>>;
  readonly localBoundsFor: (partName: string) => Promise<Bbox | undefined>;
  readonly backendFor: (partName: string) => Promise<ShapeBackend | undefined>;
  readonly worldBoundsFor: (partName: string) => Promise<Bbox | undefined>;
}

type Mate = ReturnType<Assembly['__mates']>[number];

interface MateCheckCounts {
  readonly checkedMateConnectorCount: number;
  readonly checkedFastenedMateContactCount: number;
}

/** A part the kernel holds as one solid is connected, even when its mesh has
 *  several separate skins: a sealed hollow body (a closed shell, a tank) has
 *  an outer and an inner one, and the mesh test would read the cavity wall as
 *  a floating solid one wall thickness away. */
function isSingleSolid(backend: ShapeBackend): boolean {
  try {
    return backend.solidComponents().length === 1;
  } catch {
    return false;
  }
}

const FILE_IMPORT_KINDS: ReadonlySet<string> = new Set(['importedStep', 'importedBrep', 'importedStl']);

/** True when the part's shape is a file import (STEP/BREP/STL/native CAD)
 *  that only had transforms or colours applied: those land on the import's
 *  own record, so its kind is still the import kind. A configured-instance
 *  clone is also `importedBrep` but carries no `sourcePath`, so authored
 *  geometry parked that way is still checked. */
function isUneditedFileImport(arm: Assembly, part: AssemblyPartStored): boolean {
  const record = arm.__session().getRecords().find((r) => r.id === part.originalShape.id);
  if (record === undefined || !FILE_IMPORT_KINDS.has(record.kind)) return false;
  return typeof record.metadata?.sourcePath === 'string';
}

async function collectDisconnectedPartDiagnostics(
  context: PlausibilityContext,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<void> {
  for (const part of context.arm.__parts()) {
    const backend = await context.backendFor(part.name);
    if (backend === undefined) continue;
    // An imported display mesh is a PURCHASED hardware assembly: a KiCad GLB
    // ships the PCB, its panel and its pin headers as separate glTF nodes,
    // joined in reality by solder and fasteners the visual model does not
    // tessellate. Its solids being separate is the model being faithful, not a
    // missing load path in a part we fabricate.
    if (isMeshBackend(backend)) continue;
    // The same holds for an imported BREP file used as-is (only placed or
    // coloured): a KiCad/LabWired PCB STEP export is the FR-4 substrate plus
    // its headers and components as separate solids. Once the script edits the
    // import with a boolean, the result is a part we fabricate and is checked.
    if (isUneditedFileImport(context.arm, part)) continue;
    const disconnected = isSingleSolid(backend) ? undefined : analyzeDisconnectedMesh(backend.getMesh());
    if (disconnected === undefined) continue;
    const bbox = await context.localBoundsFor(part.name);
    if (bbox === undefined) continue;
    diagnostics.push({
      code: 'assembly.mechanical.part-disconnected',
      severity: 'warning',
      partName: part.name,
      componentCount: disconnected.componentCount,
      largestComponentTriangleCount: disconnected.largestComponentTriangleCount,
      maxComponentGapMm: disconnected.maxComponentGapMm,
      bbox,
      message: `Part '${part.name}' contains ${disconnected.componentCount} disconnected solids; the farthest component is ${disconnected.maxComponentGapMm.toFixed(1)} mm from the main body.`,
      hint: `mechanical-plausibility.part-disconnected — remove decorative/floating solids from '${part.name}', or add real bridge/bracket geometry so every solid in the part shares a physical load path.`,
    });
  }
}

async function collectFixedJointDiagnostics(
  context: PlausibilityContext,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<void> {
  for (const joint of context.arm.__joints()) {
    if (joint.kind !== 'fixed') continue;
    const partAName = context.partNameById.get(joint.parentPartId);
    const partBName = context.partNameById.get(joint.childPartId);
    if (partAName === undefined || partBName === undefined) continue;
    const worldBboxA = await context.worldBoundsFor(partAName);
    const worldBboxB = await context.worldBoundsFor(partBName);
    if (worldBboxA === undefined || worldBboxB === undefined) continue;

    const contact = analyzeFastenedContact(worldBboxA, worldBboxB);
    if (contact.supported) continue;

    diagnostics.push({
      code: 'assembly.mechanical.fixed-contact-missing',
      severity: 'error',
      jointName: joint.name,
      partAName,
      partBName,
      contactAreaMm2: contact.maxContactAreaMm2,
      gapMm: contact.gapMm,
      worldBboxA,
      worldBboxB,
      message: `Fixed joint '${joint.name}' between '${partAName}' and '${partBName}' has only ${contact.maxContactAreaMm2.toFixed(1)} mm^2 of support contact and ${contact.gapMm.toFixed(1)} mm gap.`,
      hint: `mechanical-plausibility.fixed-contact-missing — move '${partBName}' into contact with '${partAName}', or add a bracket, flange, stem, bridge, or mounting face so fixed joint '${joint.name}' has a real load path instead of an air gap.`,
    });
  }
}

async function collectMateDiagnostics(
  context: PlausibilityContext,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<MateCheckCounts> {
  let checkedMateConnectorCount = 0;
  let checkedFastenedMateContactCount = 0;

  for (const mate of context.arm.__mates()) {
    checkedMateConnectorCount += await checkMateConnectorsInSolid(context, mate, diagnostics);

    if (mate.type === 'revolute') {
      await checkRevoluteSupport(context, mate, diagnostics);
    }

    if (mate.type !== 'fastened') continue;

    checkedFastenedMateContactCount += await checkFastenedMateContact(context, mate, diagnostics);
  }

  return { checkedMateConnectorCount, checkedFastenedMateContactCount };
}

async function checkMateConnectorsInSolid(
  context: SupportContext,
  mate: Mate,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<number> {
  let checked = 0;
  for (const connectorRef of [mate.a, mate.b]) {
    const parsed = parseConnectorRef(connectorRef);
    const part = context.partsByName.get(parsed.partName);
    const connector = part?.mateConnectors.find((c) => c.name === parsed.connectorName);
    if (part === undefined || connector === undefined || connector.origin.kind !== 'vec3') continue;

    checked += 1;
    const bbox = await context.localBoundsFor(part.name);
    if (bbox === undefined) continue;
    const miss = await unsupportedConnector(context, mate, part.name, connector.origin.value, connector.axis, CONNECTOR_SOLID_TOL_MM);
    if (miss === undefined) continue;
    const text = supportText(connectorRef, part.name, miss, CONNECTOR_SOLID_TOL_MM);

    diagnostics.push({
      code: 'assembly.mechanical.connector-not-in-solid',
      severity: 'error',
      mateName: mate.name,
      partName: part.name,
      connectorName: parsed.connectorName,
      connectorRef,
      distanceMm: miss.distanceMm,
      toleranceMm: CONNECTOR_SOLID_TOL_MM,
      ...nearestField(miss.nearest),
      bbox,
      message: `Mate '${mate.name}' connector '${connectorRef}' is ${miss.distanceMm.toFixed(1)} mm away from modeled material on part '${part.name}'. ${text.where} ${text.nearest}`,
      hint: `mechanical-plausibility.connector-not-in-solid — ${text.fix} so the mate has a physical load path.`,
    });
  }
  return checked;
}

interface UnsupportedConnector {
  /** Distance (mm) from the origin to the nearest grown support box. */
  readonly distanceMm: number;
  readonly nearest: NearestSupport;
  readonly neighbourCount: number;
}

/** undefined when the connector origin lies in the grown bounding box of its
 *  part or of a part fastened to it (transitively), at the rest pose. The
 *  mate being checked does not count: a fastened mate's partner sits on the
 *  connector by construction, so it cannot vouch for it. */
async function unsupportedConnector(
  context: SupportContext,
  mate: Mate,
  partName: string,
  origin: Vec3,
  axis: Vec3 | undefined,
  toleranceMm: number,
): Promise<UnsupportedConnector | undefined> {
  const own = await context.localBoundsFor(partName);
  if (own === undefined) return undefined;
  const boxes: SupportBox[] = [{ partName, bbox: own }];
  if (distanceOutsideExpandedBbox(origin, own, toleranceMm) === 0) return undefined;
  const neighbours = fastenedNeighbours(context.arm.__mates().filter((m) => m !== mate), partName);
  const poses = neighbours.length > 0 ? await context.restPoses() : undefined;
  if (poses !== undefined) {
    const partPose = poses.get(partName) ?? IDENTITY;
    for (const name of neighbours) {
      const local = await context.localBoundsFor(name);
      if (local === undefined) continue;
      const bbox = boxInPartFrame(local, partPose, poses.get(name) ?? IDENTITY);
      if (distanceOutsideExpandedBbox(origin, bbox, toleranceMm) === 0) return undefined;
      boxes.push({ partName: name, bbox });
    }
  }
  return {
    distanceMm: Math.min(...boxes.map((b) => distanceOutsideExpandedBbox(origin, b.bbox, toleranceMm))),
    nearest: nearestSupportedOrigin(origin, axis, boxes, toleranceMm),
    neighbourCount: boxes.length - 1,
  };
}

function nearestField(nearest: NearestSupport): { nearestSupportedOrigin?: Vec3 } {
  return nearest.kind === 'point' ? { nearestSupportedOrigin: nearest.origin } : {};
}

function supportText(
  connectorRef: string,
  partName: string,
  miss: UnsupportedConnector,
  toleranceMm: number,
): { where: string; nearest: string; fix: string } {
  const region = `the bounding box of '${partName}'` +
    (miss.neighbourCount > 0 ? ` or of the ${miss.neighbourCount} part(s) fastened to it` : '') +
    `, grown by ${toleranceMm} mm`;
  const where = `Support region: ${region} (part-local frame, rest pose).`;
  if (miss.nearest.kind === 'axis-misses') {
    return {
      where,
      nearest: 'No point on the mate axis lies in that region: move the axis onto supported material, or add a knuckle, bearing block, bracket or shaft support around it.',
      fix: `move the '${connectorRef}' axis onto supported material, or add support geometry around it`,
    };
  }
  const at = formatPoint(miss.nearest.origin);
  return {
    where,
    nearest: `The nearest supported origin on the mate axis is ${at} (part-local, ${miss.nearest.moveMm.toFixed(1)} mm away).`,
    fix: `move the '${connectorRef}' origin to ${at} (nearest supported point on its axis; the mated part follows the connector), or add support geometry around the current origin`,
  };
}

async function checkRevoluteSupport(
  context: PlausibilityContext,
  mate: Mate,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<void> {
  await checkRevoluteBearingGap(context, mate, diagnostics);
  await checkRevoluteConnectorSupport(context, mate, diagnostics);
}

async function checkRevoluteBearingGap(
  context: PlausibilityContext,
  mate: Mate,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<void> {
  const a = parseConnectorRef(mate.a);
  const b = parseConnectorRef(mate.b);
  const partA = context.partsByName.get(a.partName);
  const partB = context.partsByName.get(b.partName);
  const connectorA = partA?.mateConnectors.find((c) => c.name === a.connectorName);
  const connectorB = partB?.mateConnectors.find((c) => c.name === b.connectorName);
  const hasDeclaredDriveSupport = context.arm.__mechanicalJointIntents().some((intent) => intent.mate === mate.name) ||
    context.arm.__jointSupportIntents().some((intent) => intent.mate === mate.name);
  if (
    !hasDeclaredDriveSupport &&
    partA !== undefined &&
    partB !== undefined &&
    connectorA?.origin.kind === 'vec3' &&
    connectorB?.origin.kind === 'vec3' &&
    connectorA.axis !== undefined
  ) {
    const axialGapMm = await revoluteAxialGapMm(
      context,
      { name: partA.name, origin: connectorA.origin.value },
      { name: partB.name, origin: connectorB.origin.value },
      connectorA.axis,
    );
    if (axialGapMm !== undefined && axialGapMm > REVOLUTE_BEARING_AXIAL_GAP_TOL_MM) {
        diagnostics.push({
          code: 'assembly.mechanical.revolute-contact-missing',
          severity: 'error',
          mateName: mate.name,
          partAName: partA.name,
          partBName: partB.name,
          connectorARef: mate.a,
          connectorBRef: mate.b,
          axialGapMm,
          message: `Revolute mate '${mate.name}' leaves ${axialGapMm.toFixed(1)} mm of air gap between bearing material on '${partA.name}' and '${partB.name}' (parts fastened to either side included).`,
          hint: `mechanical-plausibility.revolute-contact-missing — add interleaved hinge knuckles, a clevis tab, spacer, or bearing shoulder so '${partA.name}' and '${partB.name}' have modeled support faces within ${REVOLUTE_BEARING_AXIAL_GAP_TOL_MM} mm along the hinge axis.`,
        });
    }
  }
}

async function checkRevoluteConnectorSupport(
  context: PlausibilityContext,
  mate: Mate,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<void> {
  for (const connectorRef of [mate.a, mate.b]) {
    const parsed = parseConnectorRef(connectorRef);
    const part = context.partsByName.get(parsed.partName);
    const connector = part?.mateConnectors.find((c) => c.name === parsed.connectorName);
    if (part === undefined || connector === undefined || connector.origin.kind !== 'vec3') continue;
    const bbox = await context.localBoundsFor(part.name);
    if (bbox === undefined) continue;
    const miss = await unsupportedConnector(context, mate, part.name, connector.origin.value, connector.axis, REVOLUTE_SUPPORT_TOL_MM);
    if (miss === undefined) continue;
    const text = supportText(connectorRef, part.name, miss, REVOLUTE_SUPPORT_TOL_MM);

    diagnostics.push({
      code: 'assembly.mechanical.revolute-unsupported',
      severity: 'error',
      mateName: mate.name,
      partName: part.name,
      connectorName: parsed.connectorName,
      connectorRef,
      distanceMm: miss.distanceMm,
      toleranceMm: REVOLUTE_SUPPORT_TOL_MM,
      ...nearestField(miss.nearest),
      bbox,
      message: `Revolute mate '${mate.name}' connector '${connectorRef}' is ${miss.distanceMm.toFixed(1)} mm outside modeled support material on part '${part.name}'. ${text.where} ${text.nearest}`,
      hint: `mechanical-plausibility.revolute-unsupported — ${text.fix} (a hinge knuckle, bearing block, bracket or shaft support).`,
    });
  }
}

async function checkFastenedMateContact(
  context: PlausibilityContext,
  mate: Mate,
  diagnostics: MechanicalPlausibilityDiagnostic[],
): Promise<number> {
  const a = parseConnectorRef(mate.a);
  const b = parseConnectorRef(mate.b);
  const worldBboxA = await context.worldBoundsFor(a.partName);
  const worldBboxB = await context.worldBoundsFor(b.partName);
  if (worldBboxA === undefined || worldBboxB === undefined) return 0;

  const contact = analyzeFastenedContact(worldBboxA, worldBboxB);
  if (contact.supported) return 1;

  diagnostics.push({
    code: 'assembly.mechanical.mate-contact-missing',
    severity: 'error',
    mateName: mate.name,
    partAName: a.partName,
    partBName: b.partName,
    connectorARef: mate.a,
    connectorBRef: mate.b,
    contactAreaMm2: contact.maxContactAreaMm2,
    gapMm: contact.gapMm,
    worldBboxA,
    worldBboxB,
    message: `Fastened mate '${mate.name}' between '${a.partName}' and '${b.partName}' has only ${contact.maxContactAreaMm2.toFixed(1)} mm^2 of support contact.`,
    hint: `mechanical-plausibility.mate-contact-missing — add a bracket, flange, horn, or mounting face so '${a.partName}' and '${b.partName}' share a real contact patch near mate '${mate.name}', not just a connector point.`,
  });
  return 1;
}

export function analyzeDisconnectedMesh(mesh: ReturnType<ShapeBackend['getMesh']>): {
  componentCount: number;
  largestComponentTriangleCount: number;
  maxComponentGapMm: number;
} | undefined {
  const triangleCount = Math.floor(mesh.indices.length / 3);
  if (triangleCount <= 1) return undefined;

  const { trianglesByVertexKey, triangleVertexKeys } = buildVertexAdjacency(mesh, triangleCount);
  const components = collectMeshComponents(mesh, triangleCount, trianglesByVertexKey, triangleVertexKeys);
  return summarizeMeshComponents(components);
}

function buildVertexAdjacency(
  mesh: ReturnType<ShapeBackend['getMesh']>,
  triangleCount: number,
): { trianglesByVertexKey: Map<string, number[]>; triangleVertexKeys: string[][] } {
  const trianglesByVertexKey = new Map<string, number[]>();
  const triangleVertexKeys: string[][] = [];
  for (let tri = 0; tri < triangleCount; tri++) {
    const keys: string[] = [];
    for (let corner = 0; corner < 3; corner++) {
      const vertexIndex = mesh.indices[tri * 3 + corner];
      const key = vertexKey(mesh.positions, vertexIndex);
      keys.push(key);
      const tris = trianglesByVertexKey.get(key);
      if (tris === undefined) {
        trianglesByVertexKey.set(key, [tri]);
      } else {
        tris.push(tri);
      }
    }
    triangleVertexKeys.push(keys);
  }
  return { trianglesByVertexKey, triangleVertexKeys };
}

function collectMeshComponents(
  mesh: ReturnType<ShapeBackend['getMesh']>,
  triangleCount: number,
  trianglesByVertexKey: Map<string, number[]>,
  triangleVertexKeys: string[][],
): MeshComponent[] {
  const visited = new Uint8Array(triangleCount);
  const components: MeshComponent[] = [];
  for (let start = 0; start < triangleCount; start++) {
    if (visited[start]) continue;
    const stack = [start];
    visited[start] = 1;
    const bbox: Bbox = {
      min: [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
      max: [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
    };
    const vertices = new Map<string, Vec3>();
    let componentTriangleCount = 0;

    while (stack.length > 0) {
      const tri = stack.pop();
      if (tri === undefined) continue;
      componentTriangleCount += 1;
      for (let corner = 0; corner < 3; corner++) {
        const vertexIndex = mesh.indices[tri * 3 + corner];
        expandBboxWithVertex(bbox, mesh.positions, vertexIndex);
        const key = vertexKey(mesh.positions, vertexIndex);
        if (!vertices.has(key)) vertices.set(key, readVertex(mesh.positions, vertexIndex));
      }
      for (const key of triangleVertexKeys[tri]) {
        for (const neighbor of trianglesByVertexKey.get(key) ?? []) {
          if (visited[neighbor]) continue;
          visited[neighbor] = 1;
          stack.push(neighbor);
        }
      }
    }

    components.push({ triangleCount: componentTriangleCount, bbox, vertices: [...vertices.values()] });
  }
  return components;
}

function summarizeMeshComponents(components: MeshComponent[]): {
  componentCount: number;
  largestComponentTriangleCount: number;
  maxComponentGapMm: number;
} | undefined {
  // Some OCCT triangulations do not share exact vertex coordinates across
  // adjacent faces, which can make a single complex solid look like thousands
  // of triangle components. Exact bbox clustering has pairwise vertex-distance
  // checks, so keep the review bounded and let simpler/floating parts still
  // receive the strict disconnected-solid check.
  if (components.length > MAX_COMPONENTS_FOR_EXACT_CLUSTERING) return undefined;
  const totalVertexCount = components.reduce((sum, component) => sum + component.vertices.length, 0);
  if (totalVertexCount > MAX_VERTICES_FOR_EXACT_CLUSTERING) return undefined;

  const clusters = clusterTouchingComponents(components);
  if (clusters.length <= 1) return undefined;
  clusters.sort((a, b) => b.triangleCount - a.triangleCount);
  const largest = clusters[0];
  const maxComponentGapMm = Math.max(...clusters.slice(1).map((component) => componentSeparationMm(largest, component)));
  if (maxComponentGapMm <= DISCONNECTED_COMPONENT_GAP_TOL_MM) return undefined;

  return {
    componentCount: clusters.length,
    largestComponentTriangleCount: largest.triangleCount,
    maxComponentGapMm,
  };
}

function clusterTouchingComponents(
  components: MeshComponent[],
): MeshComponent[] {
  const clustered: MeshComponent[] = [];
  const consumed = new Uint8Array(components.length);

  for (let start = 0; start < components.length; start++) {
    if (consumed[start]) continue;
    consumed[start] = 1;
    const cluster = {
      triangleCount: 0,
      vertices: [] as Vec3[],
      bbox: {
        min: [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY] as Vec3,
        max: [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY] as Vec3,
      },
    };
    const stack = [start];
    while (stack.length > 0) {
      const index = stack.pop();
      if (index === undefined) continue;
      const component = components[index];
      cluster.triangleCount += component.triangleCount;
      mergeBbox(cluster.bbox, component.bbox);
      cluster.vertices.push(...component.vertices);

      for (let candidate = 0; candidate < components.length; candidate++) {
        if (consumed[candidate]) continue;
        if (bboxGap(cluster.bbox, components[candidate].bbox) > DISCONNECTED_COMPONENT_GAP_TOL_MM) continue;
        if (!componentsHaveNearVertices(cluster, components[candidate])) continue;
        consumed[candidate] = 1;
        stack.push(candidate);
      }
    }
    clustered.push(cluster);
  }

  return clustered;
}

interface MeshComponent {
  triangleCount: number;
  bbox: Bbox;
  vertices: Vec3[];
}

function mergeBbox(target: Bbox, source: Bbox): void {
  for (let axis = 0; axis < 3; axis++) {
    target.min[axis] = Math.min(target.min[axis], source.min[axis]);
    target.max[axis] = Math.max(target.max[axis], source.max[axis]);
  }
}

function vertexKey(positions: Float32Array, vertexIndex: number): string {
  const i = vertexIndex * 3;
  return [
    Math.round(positions[i] * 1000),
    Math.round(positions[i + 1] * 1000),
    Math.round(positions[i + 2] * 1000),
  ].join(',');
}

function readVertex(positions: Float32Array, vertexIndex: number): Vec3 {
  const i = vertexIndex * 3;
  return [positions[i], positions[i + 1], positions[i + 2]];
}

function componentsHaveNearVertices(a: MeshComponent, b: MeshComponent): boolean {
  return minVertexDistanceMm(a, b) <= DISCONNECTED_COMPONENT_GAP_TOL_MM;
}

function componentSeparationMm(a: MeshComponent, b: MeshComponent): number {
  const boxGap = bboxGap(a.bbox, b.bbox);
  if (boxGap > DISCONNECTED_COMPONENT_GAP_TOL_MM) return boxGap;
  return minVertexDistanceMm(a, b);
}

function minVertexDistanceMm(a: MeshComponent, b: MeshComponent): number {
  const smaller = a.vertices.length <= b.vertices.length ? a.vertices : b.vertices;
  const larger = smaller === a.vertices ? b.vertices : a.vertices;
  let minSq = Number.POSITIVE_INFINITY;
  for (const va of smaller) {
    for (const vb of larger) {
      const dx = va[0] - vb[0];
      const dy = va[1] - vb[1];
      const dz = va[2] - vb[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < minSq) minSq = distSq;
    }
  }
  return Math.sqrt(minSq);
}

function expandBboxWithVertex(bbox: Bbox, positions: Float32Array, vertexIndex: number): void {
  const i = vertexIndex * 3;
  for (let axis = 0; axis < 3; axis++) {
    const value = positions[i + axis];
    bbox.min[axis] = Math.min(bbox.min[axis], value);
    bbox.max[axis] = Math.max(bbox.max[axis], value);
  }
}

function bboxGap(a: Bbox, b: Bbox): number {
  return Math.hypot(axisGap(a, b, 0), axisGap(a, b, 1), axisGap(a, b, 2));
}

/** Axial air gap (mm) between the two sides' bearing material along the
 *  hinge axis. A servo joint bears servo output on horn: when the mated
 *  parts alone leave a gap, each side also counts the parts fastened to it,
 *  so two links that never touch still pass. */
async function revoluteAxialGapMm(
  context: PlausibilityContext,
  a: { name: string; origin: Vec3 },
  b: { name: string; origin: Vec3 },
  axis: Vec3,
): Promise<number | undefined> {
  const backendA = await context.backendFor(a.name);
  const backendB = await context.backendFor(b.name);
  if (backendA === undefined || backendB === undefined) return undefined;
  const direct = minBearingAxialGapMm(backendA, a.origin, axis, backendB, b.origin, axis);
  if (direct <= REVOLUTE_BEARING_AXIAL_GAP_TOL_MM) return direct;
  return Math.min(direct, closestSamples(
    await sideBearingSamples(context, a.name, a.origin, axis),
    await sideBearingSamples(context, b.name, b.origin, axis),
  ));
}

/** Axial bearing samples of one side of a revolute: its part plus every part
 *  fastened to it (transitively), all measured along the connector axis in
 *  that part's frame at the rest pose. */
async function sideBearingSamples(
  context: PlausibilityContext,
  partName: string,
  origin: Vec3,
  axis: Vec3,
): Promise<number[]> {
  const out: number[] = [];
  const partPose = context.solved.poses.get(partName) ?? IDENTITY;
  for (const name of [partName, ...fastenedNeighbours(context.arm.__mates(), partName)]) {
    const backend = await context.backendFor(name);
    if (backend === undefined) continue;
    // Part frame -> member frame, so the member's own mesh is sampled.
    const toMember = (context.solved.poses.get(name) ?? IDENTITY).inverse().compose(partPose);
    out.push(...bearingProjectionSamples(backend, toMember.point(origin) as Vec3, toMember.axisDir(axis) as Vec3));
  }
  return out;
}









function analyzeFastenedContact(
  a: Bbox,
  b: Bbox,
): { supported: boolean; maxContactAreaMm2: number; gapMm: number } {
  const overlaps = [0, 1, 2].map((axis) =>
    Math.max(0, Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis])),
  );
  const gaps = [0, 1, 2].map((axis) => axisGap(a, b, axis));

  let maxContactAreaMm2 = 0;
  for (let normalAxis = 0; normalAxis < 3; normalAxis++) {
    if (gaps[normalAxis] > FASTENED_CONTACT_GAP_TOL_MM) continue;
    const tangentA = (normalAxis + 1) % 3;
    const tangentB = (normalAxis + 2) % 3;
    const contactAreaMm2 = overlaps[tangentA] * overlaps[tangentB];
    maxContactAreaMm2 = Math.max(maxContactAreaMm2, contactAreaMm2);
  }

  return {
    supported: maxContactAreaMm2 >= MIN_FASTENED_CONTACT_AREA_MM2,
    maxContactAreaMm2,
    gapMm: Math.hypot(gaps[0], gaps[1], gaps[2]),
  };
}

function axisGap(a: Bbox, b: Bbox, axis: number): number {
  if (a.max[axis] < b.min[axis]) return b.min[axis] - a.max[axis];
  if (b.max[axis] < a.min[axis]) return a.min[axis] - b.max[axis];
  return 0;
}






