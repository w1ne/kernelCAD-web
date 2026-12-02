import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { evaluateScript } from '../../../src/agent/cli/commands/evaluate';
import { runValidateCli } from '../../../src/agent/cli/commands/validate';
import { evaluateScriptTool } from '../../../src/agent/mcp/tools/evaluateScript';
import { buildModelFromFile } from '../../../src/composition/buildModel';
import { checkGeometryQuality } from '../../../src/modeling/runtime/geometryQuality';

describe('ratchet stool gallery example', () => {
  it('evaluates the exposed ratchet stool model cleanly', async () => {
    const result = await evaluateScript({ file: 'examples/gallery/ratchet-stool.kcad.ts' });

    expect(result.exitCode).toBe(0);
    expect(result.diagnostics).toEqual([]);
    expect(result.featureCount).toBeGreaterThanOrEqual(40);
  });

  it.each([1, 4, 8, 32])('builds a clear mechanism at a %i mm height adjustment', async (height) => {
    const source = await readFile('examples/gallery/ratchet-stool.kcad.ts', 'utf8');
    const code = source.replace("param('heightAdjustMm', 0,", `param('heightAdjustMm', ${height},`);
    expect(code).not.toBe(source);

    vi.stubEnv('KERNELCAD_MCP_MODE', 'hosted');
    try {
      const result = await evaluateScriptTool({ code, kernel: 'occt' });
      expect(result.sceneSummary.valid).toBe(true);
      expect(result.parts?.count).toBe(34);
      expect(result.sceneSummary.size?.[2]).toBeCloseTo((172 - height) * 0.18, 5);
      expect(result.mechanism, JSON.stringify(result.diagnostics)).toBe('real');
      expect(result.ok).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  }, 120_000);

  it('rejects height adjustments outside the rack travel', async () => {
    const source = await readFile('examples/gallery/ratchet-stool.kcad.ts', 'utf8');
    const code = source.replace("param('heightAdjustMm', 0,", "param('heightAdjustMm', 33,");
    expect(code).not.toBe(source);

    const result = await evaluateScriptTool({ code, dryRun: true });
    expect(result.ok).toBe(false);
    expect(result.refuse?.message).toContain('meta.max = 32');
  });

  it('builds the foot ring without short edges from a faceted tube section', async () => {
    const model = await buildModelFromFile({ file: 'examples/gallery/ratchet-stool.kcad.ts' });
    const part = model.records.find(record => record.kind === 'assemblyPart' &&
      record.metadata?.partName === 'circular-tubular-foot-ring-welded-around-lower-sleeve');
    const ring = part && model.shapes.get(part.id);
    if (!part || !ring) throw new Error('The ratchet stool foot ring did not build');

    expect(checkGeometryQuality(ring, part.id)).toMatchObject({
      ok: true,
      shortEdges: [],
    });
  });

  // Keep the original default-pose validation with interference enabled.
  it('examples/gallery/ratchet-stool.kcad.ts passes the physics-grounded loop', async () => {
    const result = await runValidateCli({
      file: 'examples/gallery/ratchet-stool.kcad.ts',
      epsilon: 0.01,
      includeInterference: true,
      physical: false,
      json: true,
      includePhysics: false,
    });

    expect(result.mechanismFailures ?? [], JSON.stringify(result.mechanismFailures ?? [])).toEqual([]);
    expect(result.mechanism).toBe('real');
  }, 120_000);
});
