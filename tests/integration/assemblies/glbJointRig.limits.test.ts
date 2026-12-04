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
  /** child node name -> parent node name, built from `nodes[].children`. */
  readonly parentOf: Readonly<Record<string, string>>;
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
    nodes?: Array<{ name?: string; children?: readonly number[] }>;
    scenes?: Array<{ nodes?: number[] }>;
  };
  const kc = json.asset?.extras?.kernelcad;
  const names = (json.nodes ?? []).map((n) => n.name ?? '');
  const parentOf: Record<string, string> = {};
  for (const [index, node] of (json.nodes ?? []).entries()) {
    for (const child of node.children ?? []) {
      const childName = names[child];
      if (childName !== undefined) parentOf[childName] = names[index] ?? '';
    }
  }
  return {
    ok: true,
    extras: {
      hasRig: kc?.stats?.hasRig === true,
      ...(kc?.rig !== undefined ? { rig: kc.rig } : {}),
      ...(kc?.rigWarnings !== undefined ? { rigWarnings: kc.rigWarnings } : {}),
      nodes: names,
      parentOf,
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

describe('GLB rig covers rest poses, ball chains and hybrid assemblies (#1986)', () => {
  it('offsets the exported range by the rest pose the model was solved at', async () => {
    const code = `
const a = assembly("rig-rest-pose");
const base = a.part("base", box(40, 40, 4, true));
const arm = a.part("arm", box(30, 8, 4, true).translate(15, 0, 8));
a.revolute("pivot", base, arm, { origin: [0, 0, 4], axis: [0, 0, 1], limitsDeg: [-90, 90] });
return a.solvedModel({ pivot: 30 });
`;
    const { ok, extras, error } = await exportGlb(code, 'joint-rest-pose');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'rotate', range: [-120, 60] });
    expect(extras?.parentOf['part:arm']).toBe('pivot:pivot');
    expect(extras?.parentOf['pivot:pivot']).toBe('part:base');
  }, 120_000);

  it('nests a ball-jointed chain instead of exporting an orphan root', async () => {
    const code = `
const a = assembly("rig-ball-chain");
const base = a.part("base", box(40, 40, 4, true));
const fore = a.part("fore", box(20, 8, 4, true).translate(10, 0, 8));
const tool = a.part("tool", box(10, 6, 4, true).translate(5, 0, 8));
a.ball("wrist", base, fore, { origin: [0, 0, 4] });
a.revolute("elbow", fore, tool, { origin: [20, 0, 0], axis: [0, 0, 1], limitsDeg: [-45, 45] });
return a.solvedModel({ elbow: 0, wrist: [0, 0, 0] });
`;
    const { ok, extras, error } = await exportGlb(code, 'joint-ball-chain');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.rig?.elbow).toMatchObject({ type: 'rotate', range: [-45, 45] });
    expect(extras?.parentOf['part:fore']).toBe('part:base');
    expect((extras?.rigWarnings ?? []).join('\n')).toMatch(/wrist.*ball/);
  }, 120_000);

  it('keeps joint limits when the same assembly also has mate records', async () => {
    const code = `
const a = assembly("rig-hybrid");
const base = a.part("base", box(40, 40, 4, true));
const arm = a.part("arm", box(30, 8, 4, true).translate(15, 0, 8));
const tool = a.part("tool", box(10, 6, 4, true).translate(5, 0, 8));
const co = { kind: "vec3", value: [0, 0, 4] };
const ca = [0, 0, 1];
base.connector("hinge", { type: "axis", origin: co, axis: ca });
arm.connector("hinge", { type: "axis", origin: co, axis: ca });
a.mate("hinge", "base.hinge", "arm.hinge", "revolute", { pose: 0, limitsDeg: [-90, 90] });
a.revolute("wrist", arm, tool, { origin: [30, 0, 0], axis: [0, 0, 1], limitsDeg: [-30, 30] });
return a.solvedModel({ hinge: 0, wrist: 0 });
`;
    const { ok, extras, error } = await exportGlb(code, 'hybrid-mate-joint');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.rig?.hinge).toMatchObject({ type: 'rotate', range: [-90, 90] });
    expect(extras?.rig?.wrist).toMatchObject({ type: 'rotate', range: [-30, 30] });
    expect(extras?.parentOf['part:tool']).toBe('pivot:wrist');
  }, 120_000);

  it('indexes connectors by part name without inheriting Object.prototype keys', async () => {
    const code = `
const a = assembly("rig-proto-key");
const base = a.part("constructor", box(40, 40, 4, true));
const arm = a.part("toString", box(20, 8, 4, true).translate(10, 0, 8));
a.revolute("pivot", base, arm, { origin: [0, 0, 4], axis: [0, 0, 1], limitsDeg: [-60, 60] });
return a.solvedModel({ pivot: 0 });
`;
    const { ok, extras, error } = await exportGlb(code, 'proto-key-parts');
    expect(error).toBeNull();
    expect(ok).toBe(true);
    expect(extras?.rig?.pivot).toMatchObject({ type: 'rotate', range: [-60, 60] });
    expect(extras?.parentOf['part:toString']).toBe('pivot:pivot');
  }, 120_000);
});
