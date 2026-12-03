import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { checkGeometryQualityTool } from '../../../src/agent/mcp/tools/checkGeometryQuality';
import { setParamValueTool } from '../../../src/agent/mcp/tools/setParamValue';

describe('rocket keychain thickness', () => {
  it.each([2, 4, 5])('keeps the porthole rings joined at %i mm', async (thickness) => {
    const source = await readFile('examples/v0.4/rocket-keychain.kcad.ts', 'utf8');
    const edit = await setParamValueTool({
      code: source,
      param_name: 'thickness',
      new_value: thickness,
    });

    expect(edit.ok, JSON.stringify(edit.diagnostics)).toBe(true);
    expect(edit.sceneSummary?.valid).toBe(true);
    expect(edit.sceneSummary?.size?.[2]).toBeCloseTo(thickness + 1.6, 8);
    expect(edit.new_code).toBeTypeOf('string');
    expect(await checkGeometryQualityTool({ code: edit.new_code })).toMatchObject({
      ok: true,
      counts: { faces: 27 },
      tinyFaces: [],
      shortEdges: [],
    });
  });
});
