// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuiltModel } from '../../../modeling/buildModel';

const mocks = vi.hoisted(() => ({
  evaluate: vi.fn(),
  fdm: vi.fn(),
  cnc: vi.fn(),
  mesh: vi.fn(),
}));

vi.mock('../../cli/commands/evaluate', () => ({ evaluateAndBuildScript: mocks.evaluate }));
vi.mock('../../../modeling/runtime/dfm/fdmCheck', () => ({
  checkFdmPrintability: mocks.fdm,
  FDM_FEATURE_DIAMETER_TOLERANCE_MM: 0.2,
}));
vi.mock('../../../modeling/runtime/dfm/cncCheck', () => ({
  axisVector: (token: string) => token === '+z' ? [0, 0, 1] : undefined,
  checkCncMachinability: mocks.cnc,
  CNC_CORNER_RADIUS_TOLERANCE_MM: 0.01,
}));
vi.mock('../../../modeling/runtime/dfm/meshBvh', () => ({ TriangleBvh: class { constructor(_mesh: unknown) {} } }));
vi.mock('../../../kernel/backends/occt/occtBackend', () => ({
  meshShapeForExport: mocks.mesh,
  PRINTER_PROFILE_IDS: ['generic-fdm'],
}));

import { dfmReviewTool } from './dfmReview';

function builtModel(): BuiltModel {
  const parts = [
    { name: 'printed', shape: { name: 'printed', getReplicadShape: () => ({}) }, worldTransform: { point: (p: number[]) => p } },
    { name: 'machined', shape: { name: 'machined', getReplicadShape: () => ({}) }, worldTransform: { point: (p: number[]) => p } },
    { name: 'cut', shape: { name: 'cut', getReplicadShape: () => ({}) }, worldTransform: { point: (p: number[]) => p } },
    { name: 'unspecified', shape: { name: 'unspecified', getReplicadShape: () => ({}) }, worldTransform: { point: (p: number[]) => p } },
    { name: 'motor', shape: { name: 'motor', getReplicadShape: () => ({}) }, worldTransform: { point: (p: number[]) => p } },
  ];
  const scene = { _kind: 'scene', assemblyName: 'mixed-process', parts };
  const arm = {
    __parts: () => [
      { name: 'printed', process: '3d-print' },
      { name: 'machined', process: 'cnc' },
      { name: 'cut', process: 'sheet-cut' },
      { name: 'unspecified' },
      { name: 'motor', process: 'purchased' },
    ],
  };
  return {
    records: [{ id: 'scene', kind: 'assemblyModel', metadata: { assemblyName: 'mixed-process' } }],
    shapes: new Map([['scene', scene]]),
    session: { assemblies: new Map([['mixed-process', arm]]), paramTable: {} },
  } as unknown as BuiltModel;
}

describe('dfm_review per-part process defaults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mesh.mockReturnValue({});
    mocks.fdm.mockReturnValue({ report: {
      settings: { nozzleMm: 0.4, maxOverhangDeg: 45, maxBridgeMm: 10, printer: 'generic-fdm' },
      orientation: {
        overhangs: [], sizeMm: { x: 1, y: 1, z: 1 }, fitsBed: true,
        bedContactLow: false, tipRisk: false, bedContact: { ratio: 1 },
      },
      smallFeatures: [], walls: { violations: [], thinnestMm: Number.POSITIVE_INFINITY },
    }, diagnostics: [] });
    mocks.cnc.mockReturnValue({
      settings: { toolDiameterMm: 6, maxUndercutAreaMm2: 1 },
      undercut: { areaMm2: 0 }, sharpInternalCorners: [], tightFillets: [],
    });
    mocks.evaluate.mockResolvedValue({
      evaluation: { exitCode: 0, diagnostics: [] }, model: builtModel(),
    });
  });

  it('uses each part declared process by default and preserves legacy defaults for unassigned parts', async () => {
    const result = await dfmReviewTool({ code: 'return assembly' });

    expect(result.processes).toEqual(['fdm', 'cnc', 'sheet-metal']);
    expect(mocks.fdm.mock.calls.map(([, options]) => options.part).sort()).toEqual(['printed', 'unspecified']);
    expect(mocks.cnc.mock.calls.map(([shape]) => shape.name).sort()).toEqual(['machined', 'unspecified']);
    expect(result.checks.some(check => check.part === 'cut' && check.id === 'sheet.not-sheet-metal')).toBe(true);
    expect(result.checks.some(check => check.part === 'machined' && check.process === 'cnc')).toBe(true);
    expect(result.checks.some(check => check.part === 'printed' && check.process === 'fdm')).toBe(true);
  });

  it('lets an explicit processes option override every part declaration', async () => {
    const result = await dfmReviewTool({ code: 'return assembly', processes: ['fdm'] });

    expect(result.processes).toEqual(['fdm']);
    expect(mocks.fdm).toHaveBeenCalledTimes(4);
    expect(result.checks.some(check => check.process === 'cnc' || check.process === 'sheet-metal')).toBe(false);
  });

  it("skips a part declared process: 'purchased', even under an explicit processes override", async () => {
    for (const processes of [undefined, ['fdm', 'cnc'] as const]) {
      vi.clearAllMocks();
      const result = await dfmReviewTool({ code: 'return assembly', ...(processes ? { processes: [...processes] } : {}) });
      expect(result.skippedPurchased).toEqual(['motor']);
      expect(result.checks.some(check => check.part === 'motor')).toBe(false);
      expect(mocks.fdm.mock.calls.some(([, options]) => options.part === 'motor')).toBe(false);
      expect(mocks.cnc.mock.calls.some(([shape]) => shape.name === 'motor')).toBe(false);
    }
  });
});
