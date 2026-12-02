// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// verify({ check: 'joint-range' }) and inspect({ of: 'assembly' | 'bom' })
// return the failing diagnostic's code with a script error. Without it the
// hosted error contract had only the message text and classed user model
// errors as mcp.internal.failure (kernelCAD-server#976, #979).

import { describe, expect, it } from 'vitest';
import { callMcpTool } from '../toolRegistry';

// Undeclared connector: the hosted repro from kernelCAD-server#979.
const MISSING_CONNECTOR = `
const a = assembly('rig');
a.part('p', box(10, 10, 10));
a.part('q', box(10, 10, 10).translate(20, 0, 0));
a.mate('m', 'p.nope', 'q.nope', 'revolute');
return a.model();
`;

// Unknown part option: the other kernelCAD-server#979 script.
const UNKNOWN_PART_OPTION = `
const a = assembly('rig');
a.part('p', box(10, 10, 10), { fixed: true });
return a.model();
`;

const NO_ASSEMBLY = 'return box(10, 10, 10);';

const CALLS = [
  { name: 'verify joint-range', tool: 'verify', args: { check: 'joint-range' } },
  { name: 'inspect assembly', tool: 'inspect', args: { of: 'assembly' } },
  { name: 'inspect bom', tool: 'inspect', args: { of: 'bom' } },
] as const;

describe('script error code on analysis tools', () => {
  it.each(CALLS)('$name names the missing connector as invalid input', async ({ tool, args }) => {
    const result = await callMcpTool(tool, { ...args, code: MISSING_CONNECTOR }) as Record<string, unknown>;
    expect(result.ok).toBe(false);
    // Same code evaluate_script reports; the specific code leads the message.
    expect(result.errorCode).toBe('feature.invalid-args');
    expect(result.error).toMatch(/^assembly\.mate\.connector-not-found: connector 'nope'/);
  });

  it.each(CALLS)('$name names the unknown option as invalid input', async ({ tool, args }) => {
    const result = await callMcpTool(tool, { ...args, code: UNKNOWN_PART_OPTION }) as Record<string, unknown>;
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('feature.invalid-args');
    expect(result.error).toContain("'fixed'");
  });

  it.each(CALLS)('$name marks a script with no assembly as invalid input', async ({ tool, args }) => {
    const result = await callMcpTool(tool, { ...args, code: NO_ASSEMBLY }) as Record<string, unknown>;
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('feature.invalid-args');
    expect(result.error).toContain('no assembly captured');
  });
});
