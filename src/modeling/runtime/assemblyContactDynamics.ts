// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { Assembly, AssemblyPartStored } from '../capture/assembly';
import { assemblyToMjcf, isMateExcludedContactPair, type MjcfExportResult } from './mjcfExport';
import type { CompilerDiagnostic } from '../../shared/diagnostics/diagnostic';
import type { MujocoSession, MujocoSessionFactory } from './mujocoSessionCore';
import { runContactDynamics, validateContactDynamicsStudyInput, type ContactDynamicsStudyInput,
    type ContactDynamicsResult, type ContactModel } from './contactDynamics';

export type AssemblyContactDynamicsResult =
    | (ContactDynamicsResult & { source: 'local'; mode: 'contact-dynamics'; inertiaNotes: readonly string[]; contactModel: ContactModel; assumedDensityParts: readonly string[] })
    | { ok: false; source: 'local'; mode: 'contact-dynamics'; error: string; errorCode?: string; diagnostics?: readonly CompilerDiagnostic[] };

function contactStudyParts(arm: Assembly, input: ContactDynamicsStudyInput): Map<string, AssemblyPartStored> {
    const unsupported = arm.__mates().find((mate) => !['revolute', 'prismatic', 'fastened'].includes(mate.type));
    if (unsupported) throw new Error(`Unsupported dynamics mate: ${unsupported.name} (${unsupported.type}).`);
    const parts = new Map(arm.__parts().map((part) => [part.name, part]));
    for (const pair of input.pairs) for (const name of pair.bodies) {
        const part = parts.get(name);
        if (!part || part.collisionShapes.length === 0) {
            throw new Error(`Contact body "${name}" needs explicit part.collision([...]) convex pieces.`);
        }
    }
    return parts;
}

/** Fail closed when MJCF would never resolve contact for a requested pair. */
function excludedContactPairDiagnostic(
    arm: Assembly,
    parts: ReadonlyMap<string, AssemblyPartStored>,
    input: ContactDynamicsStudyInput,
): CompilerDiagnostic | undefined {
    const pair = input.pairs.find(({ bodies }) =>
        isMateExcludedContactPair([...parts.values()], arm.__mates(), bodies[0], bodies[1]));
    if (pair === undefined) return undefined;
    const [a, b] = pair.bodies;
    return {
        target: 'export-occt', code: 'mechanism.contact-pair-excluded', severity: 'error',
        message: `Requested contact pair '${a}' / '${b}' is excluded by the mate contact policy, so its contact cannot be measured.`,
        hint: 'MJCF suppresses contact between parts in the same rigid group and across a moving mate. Model the stop or contact surface as a separate unconnected part with explicit collision pieces, then request that pair.',
    };
}

function compiledEfforts(exported: MjcfExportResult, input: ContactDynamicsStudyInput): Record<string, number> {
    const efforts: Record<string, number> = Object.create(null);
    for (const [name, effort] of Object.entries(input.efforts)) {
        const matches = exported.jointOrder.filter((joint) => joint.mateName === name);
        if (matches.length !== 1) throw new Error(`Expected one compiled scalar joint for mate "${name}".`);
        efforts[matches[0].mjcfName] = effort;
    }
    return efforts;
}

function requireCollisionPieces(session: MujocoSession, parts: ReadonlyMap<string, AssemblyPartStored>): void {
    const geoms = session.compiledGeoms();
    for (const part of parts.values()) {
        const expected = Math.max(1, part.collisionShapes.length);
        const actual = geoms.filter((geom) => geom.body === part.name && geom.group === 1 && geom.type === 'mesh').length;
        if (actual !== expected) throw new Error(`Incomplete collision geometry for "${part.name}": ${actual}/${expected} pieces.`);
    }
}

/** Browser and Node share geometry, inertia and effort checks. The injected loader
 * owns only engine construction; this function always disposes its study session. */
export async function runAssemblyContactDynamics(
    arm: Assembly,
    input: ContactDynamicsStudyInput,
    loadSession: MujocoSessionFactory,
): Promise<AssemblyContactDynamicsResult> {
    try {
        validateContactDynamicsStudyInput(input);
        const parts = contactStudyParts(arm, input);
        const excluded = excludedContactPairDiagnostic(arm, parts, input);
        if (excluded !== undefined) {
            return { ok: false, source: 'local', mode: 'contact-dynamics', error: excluded.message,
                errorCode: excluded.code, diagnostics: [excluded] };
        }
        const contactModel: ContactModel = input.contactModel ?? {
            friction: [1, 0.005, 0.0001], solref: [0.02, 1], solimp: [0.9, 0.95, 0.001],
        };
        const exported = await assemblyToMjcf(arm, { contactModel });
        if (exported.inertiaNotes.length > 0) throw new Error(`Unverified corrected inertia: ${exported.inertiaNotes.join('; ')}`);
        const efforts = compiledEfforts(exported, input);
        const session = await loadSession(exported.mjcf, exported.bodyOrder, exported.jointOrder);
        try {
            requireCollisionPieces(session, parts);
            const result = runContactDynamics(session, { ...input, efforts });
            const assumedDensityParts = [...parts.values()].filter((p) => p.massKg === undefined && p.density === undefined).map(p => p.name);
            return { ...result, source: 'local', mode: 'contact-dynamics', inertiaNotes: exported.inertiaNotes,
                contactModel, assumedDensityParts };
        } finally { session.dispose(); }
    } catch (error) {
        return { ok: false, source: 'local', mode: 'contact-dynamics', error: error instanceof Error ? error.message : String(error) };
    }
}
