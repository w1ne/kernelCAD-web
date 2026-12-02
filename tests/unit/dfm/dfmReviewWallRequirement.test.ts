// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { dfmReviewTool } from '../../../src/agent/mcp/tools/dfmReview';

describe('dfm_review explicit FDM wall requirement', () => {
  beforeAll(async () => { await initOcct(); }, 60000);

  it('fails a 1.15 mm plate against 2 mm while the default nozzle check passes', async () => {
    const code = 'return box(20, 20, 1.15);';
    const defaultReview = await dfmReviewTool({ code, processes: ['fdm'], nozzle_mm: 0.4 });
    const requested = await dfmReviewTool({ code, processes: ['fdm'], nozzle_mm: 0.4, min_wall_mm: 2 });
    expect(defaultReview.checks.find(c => c.id === 'fdm.min-wall')).toMatchObject({ status: 'pass', limit: 0.8 });
    expect(requested.ok).toBe(true);
    expect(requested.verdict).toBe('fail');
    expect(requested.checks.find(c => c.id === 'fdm.min-wall')).toMatchObject({
      status: 'fail', value: expect.closeTo(1.15, 3), limit: 2, unit: 'mm', op: '>=',
    });
    expect(requested.fdm?.[0].result.settings.minWallMm).toBe(2);
    expect(requested.diagnostics.some(d => d.code === 'dfm.wall.too-thin' && d.severity === 'error')).toBe(true);
    expect(requested.diagnostics.find(d => d.code === 'dfm.wall.too-thin')?.message).toContain('declared minimum (2.00 mm)');
  });

  it('retains the two-nozzle floor when the requested minimum is smaller', async () => {
    const reviewed = await dfmReviewTool({ code: 'return box(20, 20, 0.6);', processes: ['fdm'], nozzle_mm: 0.4, min_wall_mm: 0.2 });
    expect(reviewed.checks.find(c => c.id === 'fdm.min-wall')).toMatchObject({ status: 'fail', limit: 0.8 });
    expect(reviewed.diagnostics.some(d => d.code === 'dfm.fdm.wall-below-nozzle')).toBe(true);
  });

  it('passes a plate that satisfies the explicit requirement and records that limit', async () => {
    const reviewed = await dfmReviewTool({ code: 'return box(20, 20, 2.5);', processes: ['fdm'], min_wall_mm: 2 });
    expect(reviewed.verdict).toBe('pass');
    expect(reviewed.checks.find(c => c.id === 'fdm.min-wall')).toMatchObject({ status: 'pass', value: expect.closeTo(2.5, 3), limit: 2 });
  });
});
