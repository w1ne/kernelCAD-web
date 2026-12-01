// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { initOcct, OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import { clearActiveMcpSession } from '../activeSession';
import { evaluateScriptTool } from './evaluateScript';
import { addFeatureTool } from './addFeature';

beforeAll(async () => { await initOcct(); });
beforeEach(() => clearActiveMcpSession());
it('returns step validity and honest snapshot availability for a full evaluation', async () => {
  const out = await evaluateScriptTool({ code: 'return box(10, 10, 10);' });
  expect(out.step?.validity.status, JSON.stringify(out.step)).toBe('valid');
  expect(out.step?.validity.volume).toBeCloseTo(1000);
  expect(out.step?.snapshots.status).toBeDefined();
});
it('builds a shape scaled by a numeric ParamRef', async () => {
  const out = await evaluateScriptTool({
    code: `const hexSize = param('hexSize', 2); return box(4, 4, 4).scale(hexSize);`,
  });
  expect(out.ok).toBe(true);
  expect(out.sceneSummary.size).toEqual([8, 8, 8]);
});
it('measures every assembly part without treating the scene as a single shape', async () => {
  const out = await evaluateScriptTool({ code: `
    const a = assembly('step evidence');
    a.part('body', box(10, 10, 10));
    a.part('cover', box(5, 5, 5).translate(30, 0, 0));
    return a.model();
  `, skipMechanismCheck: true });
  expect(out.ok).toBe(true);
  expect(out.parts?.count).toBe(2);
  expect(out.step?.validity.status, JSON.stringify(out.step)).toBe('valid');
  expect(out.step?.validity.volume).toBeCloseTo(1125);
  expect(out.step?.snapshots.error).not.toMatch(/boundingBox is not a function/);
  expect(out.sceneSummary.size).toEqual([35, 10, 10]);
});
it('omits geometry evidence for dry runs', async () => {
  const out = await evaluateScriptTool({ code: 'return box(10, 10, 10);', dryRun: true });
  expect(out.step).toBeUndefined();
});
it('reports failed modeling steps as invalid', async () => {
  const out = await evaluateScriptTool({ code: 'throw new Error("broken step");' });
  expect(out.step?.validity.status).toBe('invalid');
  expect(out.step?.snapshots.status).toBe('unavailable');
});
it('turns ParamRef-method misuse on a plain number into an actionable diagnostic', async () => {
  const out = await evaluateScriptTool({
    code: `const hookWidth = 18; hookWidth.divide(2); return box(1, 1, 1);`,
    dryRun: true,
  });
  const diagnostic = out.diagnostics.find((item) => item.code === 'feature.invalid-args');
  expect(diagnostic).toBeDefined();
  expect(diagnostic?.message).toContain('hookWidth.divide is not a function');
  expect(diagnostic?.message).not.toMatch(/\n\s+at /);
  expect(diagnostic?.hint).toContain('hookWidth is a plain number');
  expect(diagnostic?.hint).toContain('use / * + - on numbers');
});
it('forwards step evidence through modeling edit tools', async () => {
  const out = await addFeatureTool({ code: 'const body = box(10, 10, 10); return body;', feature_code: 'const extra = box(2, 2, 2);' });
  expect(out.step?.validity.status).toBe('valid');
});

it('certifies the whole Scene created from a multi-Shape array return', async () => {
  const out = await evaluateScriptTool({ code: `
    const body = box(10, 10, 10);
    const cover = box(5, 5, 5).translate(30, 0, 0);
    return [body, cover];
  ` });
  expect(out.ok).toBe(true);
  expect(out.parts).toEqual({ count: 2, names: ['body', 'cover'] });
  expect(out.step?.validity.status).toBe('valid');
  expect(out.step?.validity.volume).toBeCloseTo(1125);
  expect(out.step?.snapshots.status).toBeDefined();
  expect(out.sceneSummary.size).toEqual([35, 10, 10]);
});

it('serializes no BREP and leaves no step directory when no browser can render the snapshots', async () => {
  vi.stubEnv('PW_CDP_URL', '');
  const exportBREP = vi.spyOn(OcctBackend.prototype, 'exportBREP');
  try {
    const code = `
      const a = assembly('step evidence');
      a.part('body', box(10, 10, 10));
      a.part('cover', box(5, 5, 5).translate(30, 0, 0));
      return a.model();
    `;
    await evaluateScriptTool({ code, skipMechanismCheck: true });
    // The second call also captures the previous session state.
    const out = await evaluateScriptTool({ code, skipMechanismCheck: true });
    expect(out.step?.validity).toMatchObject({ status: 'valid' });
    expect(out.step?.validity.volume).toBeCloseTo(1125);
    expect(out.step?.snapshots.status).toBe('unavailable');
    expect(out.step?.snapshots.error).toBe('Step snapshots require an existing browser attachment (PW_CDP_URL).');
    expect(out.step?.snapshots.frame?.bounds.max[0]).toBeCloseTo(35);
    expect(out.step?.snapshots.out_dir).toBeUndefined();
    expect(exportBREP).not.toHaveBeenCalled();
  } finally { exportBREP.mockRestore(); vi.unstubAllEnvs(); }
});
it.each(['', '   \n'])('refuses empty source with ok:false (server#979) %#', async (code) => {
  const out = await evaluateScriptTool({ code });
  expect(out.ok).toBe(false);
  expect(out.diagnostics[0]).toMatchObject({ code: 'feature.invalid-args', severity: 'error' });
});
it('refuses a script that does not parse (server#982)', async () => {
  const out = await evaluateScriptTool({ code: 'const a = assembly("x");\nreturn a.model(' });
  expect(out.ok).toBe(false);
  expect(out.diagnostics[0]).toMatchObject({ code: 'cli.script-exception', severity: 'error' });
  expect(out.diagnostics[0]?.message).toMatch(/^SyntaxError: /);
});
