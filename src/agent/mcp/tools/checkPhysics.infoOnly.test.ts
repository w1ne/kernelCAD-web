// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkMechanismTruth } from '../../../modeling/runtime/mechanismTruth';
import { evaluateAndBuildScript } from '../../cli/commands/evaluate';
import { checkPhysicsTool } from './checkPhysics';

vi.mock('../../cli/commands/evaluate', () => ({ evaluateAndBuildScript: vi.fn() }));
vi.mock('../../../modeling/runtime/mechanismTruth', () => ({ checkMechanismTruth: vi.fn() }));
vi.mock('../../../modeling/runtime/mujocoSession', () => ({ loadMujocoSession: vi.fn() }));

const infoFinding = {
  target: 'export-occt', code: 'mechanism.drops-on-release', severity: 'info' as const,
  message: 'A free passive joint moved under gravity; this is informational, not a defect.',
};

describe('verify physics diagnostic severity', () => {
  beforeEach(() => {
    vi.mocked(evaluateAndBuildScript).mockResolvedValue({
      evaluation: { exitCode: 0, diagnostics: [] },
      model: { session: { assemblies: new Map([['arm', {}]]) } },
    } as Awaited<ReturnType<typeof evaluateAndBuildScript>>);
    vi.mocked(checkMechanismTruth).mockResolvedValue({
      mechanism: 'real', failures: [infoFinding], coverage: { poses: 1, joints: 1, physics: true, sweep: true },
    } as Awaited<ReturnType<typeof checkMechanismTruth>>);
  });

  it('passes an info-only passive-joint diagnostic', async () => {
    const result = await checkPhysicsTool({ code: 'assembly script' });
    expect(result).toMatchObject({ ok: true, source: 'local', mechanism: 'real', failures: [infoFinding] });
  });

  it('reports a non-assembly script as invalid args, not an evaluation failure (server#979)', async () => {
    vi.mocked(evaluateAndBuildScript).mockResolvedValueOnce({
      evaluation: { exitCode: 0, diagnostics: [] },
      model: { session: { assemblies: new Map() } },
    } as unknown as Awaited<ReturnType<typeof evaluateAndBuildScript>>);
    const result = await checkPhysicsTool({ code: 'return box(1, 1, 1);' });
    expect(result).toMatchObject({ ok: false, errorCode: 'feature.invalid-args' });
    expect((result as { error: string }).error).toMatch(/no assembly captured/);
  });

  it('reports empty source as invalid args, not "Script evaluation failed." (server#979)', async () => {
    vi.mocked(evaluateAndBuildScript).mockResolvedValueOnce({
      evaluation: { exitCode: 0, diagnostics: [] },
      model: undefined,
    } as unknown as Awaited<ReturnType<typeof evaluateAndBuildScript>>);
    const result = await checkPhysicsTool({ code: '' });
    expect(result).toMatchObject({ ok: false, errorCode: 'feature.invalid-args' });
  });

  it('keeps the script exception when evaluation failed (server#982)', async () => {
    vi.mocked(evaluateAndBuildScript).mockResolvedValueOnce({
      evaluation: { exitCode: 1, diagnostics: [{ target: 'export-occt', code: 'cli.script-exception', severity: 'error', message: "SyntaxError: ')' expected. (input.ts:1:5)" }] },
      model: undefined,
    } as unknown as Awaited<ReturnType<typeof evaluateAndBuildScript>>);
    const result = await checkPhysicsTool({ code: 'f(' });
    expect(result).toMatchObject({ ok: false, errorCode: 'cli.script-exception' });
  });

  it('reports the real error when a non-assembly script also failed (server#979)', async () => {
    vi.mocked(evaluateAndBuildScript).mockResolvedValueOnce({
      evaluation: { exitCode: 1, diagnostics: [{ target: 'export-occt', code: 'cli.script-exception', severity: 'error', message: 'ReferenceError: nope is not defined' }] },
      model: { session: { assemblies: new Map() } },
    } as unknown as Awaited<ReturnType<typeof evaluateAndBuildScript>>);
    const result = await checkPhysicsTool({ code: 'nope(); return box(1, 1, 1);' });
    expect(result).toMatchObject({ ok: false, errorCode: 'cli.script-exception', error: 'ReferenceError: nope is not defined' });
  });
});
