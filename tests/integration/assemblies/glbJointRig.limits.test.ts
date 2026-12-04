// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Issue #1986 — a revolute joint authored through the joint tree
// (`a.revolute(..., { limitsDeg })`) reached GLB export with no rig at all:
// `buildSceneRig` only ran for mate-based assemblies, so every authored
// `limitsDeg` / `limitsMm` was silently dropped and the exported asset had
// `stats.hasRig: false`. Authored limits must survive the export boundary,
// and an un-authored (continuous) joint must fall back to a bounded ±180°
// range instead of vanishing.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';

const dir = mkdtempSync(join(tmpdir(), 'kcad-glb-joint-rig-'));

interface RigEntry {
  readonly type: 'rotate' | 'slide';
  readonly range: readonly [number, number];
  readonly node: string;
  readonly slideRange?: readonly [number, number];
}

interface KernelExtras {
  readonly hasRig: boolean;
  readonly rig?: Record<string, RigEntry>;
  readonly rigWarnings?: readonly string[];
  readonly nodes: readonly string[];
}

function jointScript(limits: string, kind = 'revolute'): string {
  return `
const a = assembly("rig-joint");
const base = a.part("base", box(40, 40, 4, true));
const arm = a.part("arm", box(30, 8, 4, true).translate(15, 0, 8));
a.${kind}("pivot", base, arm, { origin: [0, 0, 4], axis: [0, 0, 1]${limits} });
return a.solvedModel({ pivot: 0 });
`;
}

async function exportGlb(code: string, label: string): Promise<{ ok: boolean; extras: KernelExtras | null; error: unknown }> {
  const output = join(dir, `${label}.glb`);
  const res = (await callMcpTool('export', {
    target: 'model',
    code,
    output_path: output,
    format: 'glb',
    no_verify: true,
  })) as { ok?: boolean; error?: unknown; errorCode?: string };
  if (res.ok !== true) return { ok: false, extras: null, error: res.error ?? res.errorCode ?? res };
  const buf = readFileSync(output);
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8')) as {
    asset?: { extras?: { kernelcad?: { stats?: { hasRig?: boolean }; rig?: Record<string, RigEntry>; rigWarnings?: readonly string[] } } };
    nodes?: Array<{ name?: string }>;
  };
  const kc = json.asset?.extras?.kernelcad;
  return {
    ok: true,
    extras: {
      hasRig: kc?.stats?.hasRig === true,
      ...(kc?.rig !== undefined ? { rig: kc.rig } : {}),
      ...(kc?.rigWarnings !== undefined ? { rigWarnings: kc.rigWarnings } : {}),
      nodes: (json.nodes ?? []).map((n) => n.name ?? ''),
    },
    error: null,
  };
}

describe('GLB export preserves joint-tree revolute limits (#1986)', () => {
  it('exports an authored ±90° servo sweep as a ±90° rig range', async () => {
    const { ok, extras, error } = await exportGlb(jointScript(', limitsDeg: [-90, 90]'), 'joint-90');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.hasRig).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'rotate', range: [-90, 90] });
  }, 120_000);

  it('exports a continuous ±180° wheel limit exactly as authored', async () => {
    const { ok, extras, error } = await exportGlb(jointScript(', limitsDeg: [-180, 180]'), 'joint-180');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.hasRig).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'rotate', range: [-180, 180] });
  }, 120_000);

  it('falls back to a bounded ±180° range for an un-authored revolute joint', async () => {
    const { ok, extras } = await exportGlb(jointScript(''), 'joint-none');
    expect(ok).toBe(true);
    expect(extras?.hasRig).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'rotate', range: [-180, 180] });
    expect(extras?.rigWarnings ?? []).toEqual([]);
  }, 120_000);

  it('exports a prismatic joint with its authored millimetre stroke', async () => {
    const { ok, extras } = await exportGlb(jointScript(', limitsMm: [0, 20]', 'prismatic'), 'joint-prismatic');
    expect(ok).toBe(true);
    expect(extras?.hasRig).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'slide', range: [0, 20] });
  }, 120_000);

  it('keeps the mate-authored rig range unchanged', async () => {
    const code = `
const a = assembly("rig-mate");
const base = a.part("base", box(40, 40, 4, true));
const arm = a.part("arm", box(30, 8, 4, true).translate(15, 0, 8));
const co = { kind: "vec3", value: [0, 0, 4] };
const ca = [0, 0, 1];
base.connector("hinge", { type: "axis", origin: co, axis: ca });
arm.connector("hinge", { type: "axis", origin: co, axis: ca });
a.mate("hinge", "base.hinge", "arm.hinge", "revolute", { pose: 0, limitsDeg: [-90, 90] });
return a.solvedModel({ hinge: 0 });
`;
    const { ok, extras, error } = await exportGlb(code, 'mate-90');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.hasRig).toBe(true);
    expect(extras?.rig?.hinge).toMatchObject({ type: 'rotate', range: [-90, 90] });
  }, 120_000);
});
