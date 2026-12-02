import { describe, it, expect, beforeAll } from 'vitest';
import { transpileTs } from '../../../src/modeling/runtime/transpile';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';

// kernelCAD-server#982: `ts.transpileModule` error-recovers, so a truncated
// or garbage-tailed script used to come out as valid JS, run, and be saved.
const UNCLOSED = "const a = assembly('x'); a.part('p', box(1,1,1)); return a.model(";
const GARBAGE_TAIL = "const a = assembly('x'); a.part('p', box(1,1,1)); return a.model(); }}}{{ @@";

function thrown(run: () => unknown): { code?: string; message?: string } {
  try {
    run();
  } catch (e) {
    return e as { code?: string; message?: string };
  }
  throw new Error('expected a throw');
}

describe('transpileTs refuses source that does not parse (#982)', () => {
  it('rejects an unclosed call instead of closing it', () => {
    const e = thrown(() => transpileTs(UNCLOSED, 'test.kcad.ts'));
    expect(e.code).toBe('cli.script-exception');
    // Reported at the end of the source, where the call is left open.
    expect(e.message).toBe(`SyntaxError: Argument expression expected. (test.kcad.ts:1:${UNCLOSED.length + 1})`);
  });

  it('rejects trailing garbage instead of dropping it, at its original line', () => {
    const e = thrown(() => transpileTs(`const x = 1;\n${GARBAGE_TAIL}`, 'test.kcad.ts'));
    expect(e.code).toBe('cli.script-exception');
    expect(e.message).toMatch(/^SyntaxError: .+ \(test\.kcad\.ts:2:\d+\)$/);
  });

  it('still accepts a top-level return / await and TypeScript-only syntax', () => {
    expect(() => transpileTs('const v = await Promise.resolve(1);\nreturn v;', 'test.kcad.ts')).not.toThrow();
    expect(() => transpileTs('enum Side { Left, Right }\nreturn Side.Right;', 'test.kcad.ts')).not.toThrow();
  });
});

// #1888: a stray `}` closes the runtime's wrapper function, and the wrapper's
// own `}` then closes a function the script opens, so the file parses.
const ESCAPE = "const a = assembly('x');\nreturn 1; } function zz() {";

describe('transpileTs refuses a script that closes its wrapper (#1888)', () => {
  it('reports the escaping brace on the fast path and with enum syntax', () => {
    for (const code of [ESCAPE, `enum Side { Left }\n${ESCAPE}`]) {
      const e = thrown(() => transpileTs(code, 'test.kcad.ts'));
      const line = code.split('\n').length;
      expect(e.message).toBe(
        `SyntaxError: Unexpected '}': it closes the script before the end of the file. (test.kcad.ts:${line}:11)`,
      );
    }
  });

  it('still accepts braces inside strings, comments and templates', () => {
    expect(() => transpileTs('const s = "}"; /* } */ return `${s}}`;', 'test.kcad.ts')).not.toThrow();
  });
});

describe('runScript surfaces the SyntaxError instead of a recovered model (#982)', () => {
  beforeAll(async () => { await initOcct(); });

  it.each([['unclosed paren', UNCLOSED], ['garbage tail', GARBAGE_TAIL], ['wrapper escape (#1888)', ESCAPE]])('%s', async (_label, code) => {
    await expect(runScript({ code, fileName: 'test.kcad.ts' })).rejects.toMatchObject({
      code: 'cli.script-exception',
      message: expect.stringMatching(/^SyntaxError: /),
    });
  });
});
