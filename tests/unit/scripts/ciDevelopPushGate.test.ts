// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// Merges to `develop` used to land unverified: ci.yml fired only on
// pull_request, so a PR tested against a stale base (e.g. an OCCT bump that
// left catalog/index.json stale) went green and broke every later PR.
const ci = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
const jobs = ci.jobs as Record<string, { name?: string; if?: string; needs?: string[] | string; steps?: { run?: string }[]; strategy?: { matrix?: { shard?: number[] } } }>;

describe('ci.yml develop push gate', () => {
  it('runs on push to develop and still on pull requests to develop', () => {
    expect(ci.on.push.branches).toContain('develop');
    expect(ci.on.pull_request.branches).toContain('develop');
    for (const path of ['catalog/index.json', 'src/kernel/x.ts', 'package.json', 'package-lock.json']) {
      const excluded = (ci.on.push.paths as string[]).filter(p => p.startsWith('!'))
        .some(p => p === `!${path}` || (p.endsWith('/**') && path.startsWith(p.slice(1, -2))));
      expect(excluded, path).toBe(false);
    }
  });

  it('keeps push and pull_request runs in separate concurrency groups', () => {
    expect(ci.concurrency.group).toContain('github.event_name');
    expect(ci.concurrency.group).toContain('github.event.pull_request.number');
  });

  it('runs lint, build-and-checks and the catalog index freshness gate on a develop push', () => {
    const detect = (jobs.changes.steps ?? []).map(s => s.run ?? '').join('\n');
    expect(detect).toMatch(/"\$EVENT" = "push" \] && \[ "\$REF" = "refs\/heads\/develop" \][\s\S]*push_gate=true/);
    for (const name of ['lint', 'build-and-checks']) expect(jobs[name].if ?? '', name).not.toContain('push_gate');
    expect(jobs['catalog-index'].steps?.map(s => s.run ?? '').join('\n')).toContain('tests/integration/catalog/catalogIndex.test.ts');
    expect(jobs.test.needs).toContain('catalog-index');
  });

  it('runs the catalog index freshness gate as its own job on both PRs and pushes', () => {
    // It rebuilds and exports every asset (2,100 today). As a dedicated job it
    // never unbalances a shard, so it is required on the PR path too.
    // Draft PRs (light=true) run it once they are marked ready.
    // Only a PR whose files are all on the allow-list (tests/unit, eval, docs ...)
    // turns `catalog` off; it defaults to true, so a push never skips it.
    expect(jobs['catalog-index'].if).toBe("needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.light != 'true' && needs.changes.outputs.catalog == 'true'");
    const detect = (jobs.changes.steps ?? []).map(s => s.run ?? '').join('\n');
    expect(detect).toMatch(/\ncatalog=true\n/);
    // The full catalog is rebuilt as 4 kit shards that must cover every kit.
    expect(jobs['catalog-index'].strategy?.matrix?.shard).toEqual([1, 2, 3, 4]);
    expect(JSON.stringify(jobs['catalog-index'])).toContain('KCAD_CATALOG_SHARD');
    // And therefore excluded from the sharded run, so no shard pays its cost.
    const shardRuns = (jobs['test-shard'].steps ?? []).map(s => s.run ?? '').join('\n');
    expect(shardRuns).toContain("--exclude 'tests/integration/catalog/catalogIndex.test.ts'");
  });

  it('leaves the full 8-shard suite on the PR path', () => {
    expect(jobs['test-shard'].strategy?.matrix?.shard).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(jobs['test-shard'].if).toBe("needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.push_gate != 'true' && needs.changes.outputs.light != 'true'");
  });

  it('gives draft PRs the light lane and never reports the required `test` name from it', () => {
    const detect = (jobs.changes.steps ?? []).map(s => s.run ?? '').join('\n');
    expect(detect).toMatch(/"\$EVENT" = "pull_request" \] && \[ "\$DRAFT" = "true" \][\s\S]*light=true/);
    // The light decision is made before the outputs are written.
    expect(detect.indexOf('light=true')).toBeLessThan(detect.indexOf('echo "reference_parts='));
    expect(jobs['changed-tests'].if).toBe("needs.changes.outputs.light == 'true' && needs.changes.outputs.docs_only != 'true'");
    expect(jobs.test.needs).toContain('changed-tests');
    expect(jobs.test.if).toBe('always()');
    expect(jobs.test.name).toContain("'test (draft-light)'");
  });

  it('runs every related-test shard and requires the complete matrix', () => {
    expect(jobs['changed-tests'].strategy?.matrix?.shard).toEqual([1, 2, 3, 4]);
    const runs = (jobs['changed-tests'].steps ?? []).map(s => s.run ?? '').join('\n');
    expect(runs).toContain('--changed "origin/${{ github.base_ref }}" --passWithNoTests --shard=${{ matrix.shard }}/4');
    const gate = (jobs.test.steps ?? []).map(s => s.run ?? '').join('\n');
    expect(gate).toContain('[ "${{ needs.changed-tests.result }}" = "success" ]');
  });
});

describe('draft related-test renderer setup', () => {
  it.each([
    ['hose barb', 'tests/integration/catalog/hoseBarbFidelity.test.ts', true],
    ['DIN rail end stop', 'tests/integration/catalog/dinRailEndStopFidelity.test.ts', true],
    ['another test', 'tests/unit/kinematic/example.test.ts', false],
    ['no tests', '', false],
  ])('prepares the renderer only when %s is selected', (_name, selected, needsRenderer) => {
    const result = runRendererSetup(selected);
    expect(result.status).toBe(0);
    expect(result.calls.includes('npm run build:player')).toBe(needsRenderer);
    expect(result.calls.includes('npx playwright install chromium --only-shell')).toBe(needsRenderer);
    expect(result.githubEnv.includes('PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64')).toBe(needsRenderer);
  });

  it('fails the job when related-test discovery fails', () => {
    const result = runRendererSetup('', true);
    expect(result.status).not.toBe(0);
    expect(result.calls).not.toContain('npm run build:player');
  });

  it('fails the job when the player build fails and does not install a browser', () => {
    const result = runRendererSetup('tests/integration/catalog/hoseBarbFidelity.test.ts', false, 'build');
    expect(result.status).not.toBe(0);
    expect(result.calls).toContain('npm run build:player');
    expect(result.calls).not.toContain('npx playwright install chromium --only-shell');
  });

  it('fails the job when the browser installation fails', () => {
    const result = runRendererSetup('tests/integration/catalog/hoseBarbFidelity.test.ts', false, 'install');
    expect(result.status).not.toBe(0);
    expect(result.calls).toContain('npm run build:player');
    expect(result.calls).toContain('npx playwright install chromium --only-shell');
  });
});

function runRendererSetup(selected: string, discoveryFails = false, setupFails?: 'build' | 'install') {
  const dir = mkdtempSync(join(tmpdir(), 'kcad-ci-renderer-'));
  try {
    const calls = join(dir, 'calls');
    const githubEnv = join(dir, 'github-env');
    writeFileSync(calls, '');
    writeFileSync(githubEnv, '');
    writeFileSync(join(dir, 'npx'), `#!/bin/bash
if [ "$1" = vitest ]; then
  [ "$DISCOVERY_FAILS" = 0 ] || exit 42
  printf '%s\\n' "$SELECTED_TESTS"
else
  printf 'npx %s\\n' "$*" >> "$CALLS"
  [ "$SETUP_FAILS" != install ] || exit 43
fi
`, { mode: 0o755 });
    writeFileSync(join(dir, 'npm'), `#!/bin/bash
printf 'npm %s\\n' "$*" >> "$CALLS"
[ "$SETUP_FAILS" != build ] || exit 44
`, { mode: 0o755 });
    const step = jobs['changed-tests'].steps?.find(({ run }) => run?.includes('test_files='))?.run;
    if (!step) throw new Error('Missing related-test renderer setup');
    const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step.replaceAll('${{ github.base_ref }}', 'develop')], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CALLS: calls, GITHUB_ENV: githubEnv,
        SELECTED_TESTS: selected, DISCOVERY_FAILS: discoveryFails ? '1' : '0', SETUP_FAILS: setupFails ?? '' },
      encoding: 'utf8',
    });
    if (result.error) throw result.error;
    return { status: result.status, calls: readFileSync(calls, 'utf8'), githubEnv: readFileSync(githubEnv, 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The repo default keeps artifacts 90 days; large catalog GLBs and eval
// output then accumulate against the storage quota. Every upload must opt in
// to a short, explicit retention.
describe('workflow artifact retention', () => {
  it('bounds retention-days on every actions/upload-artifact step', () => {
    const dir = '.github/workflows';
    const uploads: { where: string; retention: unknown }[] = [];
    for (const file of readdirSync(dir).filter(f => /\.ya?ml$/.test(f))) {
      const wf = parse(readFileSync(`${dir}/${file}`, 'utf8')) as { jobs?: Record<string, { steps?: { uses?: string; with?: Record<string, unknown> }[] }> };
      for (const [job, def] of Object.entries(wf?.jobs ?? {})) {
        for (const [i, step] of (def.steps ?? []).entries()) {
          if (!step.uses?.startsWith('actions/upload-artifact@')) continue;
          uploads.push({ where: `${file} ${job} step ${i}`, retention: step.with?.['retention-days'] });
        }
      }
    }
    expect(uploads.length).toBeGreaterThan(0);
    for (const { where, retention } of uploads) {
      expect(Number.isInteger(retention), `${where}: retention-days must be an integer, got ${JSON.stringify(retention)}`).toBe(true);
      expect(retention as number, where).toBeGreaterThanOrEqual(1);
      expect(retention as number, where).toBeLessThanOrEqual(30);
    }
  });
});
