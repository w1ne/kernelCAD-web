// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/catalog/build123dCatalogAsset.ts
//
// Evaluate a build123d catalog source (`catalog/kits/<kit>/<id>.py`) with
// `scripts/evalBuild123dCatalogAsset.py`. The interpreter is
// KERNELCAD_CAD_PYTHON, else `python3`; it must have build123d installed.

import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CatalogParam } from '../../shared/assets/catalogSchema';

const EVALUATOR = join('scripts', 'evalBuild123dCatalogAsset.py');
const TIMEOUT_MS = 120_000;

export interface Build123dCatalogResult {
  /** Fields of the script's `meta(...)` call, or null when it has none. */
  meta: Record<string, unknown> | null;
  params: CatalogParam[];
  presets: Record<string, Record<string, string | number | boolean>>;
  palette: Array<{ name: string; color: string; parts: string[] }>;
  stats: { triangles: number; sizeM: [number, number, number]; minUpM: number; materials: number };
}

export interface Build123dCatalogOutput {
  result: Build123dCatalogResult;
  glb: Uint8Array;
  /** Present when `step: true` was requested. */
  step?: Uint8Array;
}

export interface Build123dCatalogOptions {
  /** Param overrides (a preset's values). Unknown names fail the run. */
  params?: Readonly<Record<string, unknown>>;
  /** Fail when the GLB has more triangles than this. */
  maxTriangles?: number;
  step?: boolean;
}

export function build123dPython(): string {
  return process.env.KERNELCAD_CAD_PYTHON ?? 'python3';
}

/** True when the configured interpreter can import build123d. */
export function build123dAvailable(): boolean {
  const probe = spawnSync(build123dPython(), ['-I', '-c', 'import build123d'], { stdio: 'ignore', timeout: 60_000 });
  return probe.status === 0;
}

/** Run one catalog `.py` source (path relative to the repo root). Rejects with the evaluator's message. */
export async function evalBuild123dCatalogAsset(
  repoRoot: string,
  source: string,
  options: Build123dCatalogOptions = {},
): Promise<Build123dCatalogOutput> {
  const out = mkdtempSync(join(tmpdir(), 'kcad-catalog-b123d-'));
  try {
    const args = ['-I', join(repoRoot, EVALUATOR), join(repoRoot, source), '--out', out];
    if (options.params !== undefined && Object.keys(options.params).length > 0) {
      const paramsFile = join(out, 'params.json');
      writeFileSync(paramsFile, JSON.stringify(options.params));
      args.push('--params', paramsFile);
    }
    if (options.maxTriangles !== undefined) args.push('--max-triangles', String(options.maxTriangles));
    if (options.step === true) args.push('--step');
    await runPython(args);
    return {
      result: JSON.parse(readFileSync(join(out, 'result.json'), 'utf8')) as Build123dCatalogResult,
      glb: new Uint8Array(readFileSync(join(out, 'asset.glb'))),
      ...(options.step === true ? { step: new Uint8Array(readFileSync(join(out, 'asset.step'))) } : {}),
    };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function runPython(args: readonly string[]): Promise<void> {
  const python = build123dPython();
  return new Promise((resolve, reject) => {
    execFile(python, [...args], { timeout: TIMEOUT_MS, maxBuffer: 1 << 26 }, (error, _stdout, stderr) => {
      if (error === null) {
        resolve();
        return;
      }
      const reported = /^error: (.*)$/m.exec(stderr)?.[1];
      const detail = reported ?? ((error as NodeJS.ErrnoException).code === 'ENOENT'
        ? `Python interpreter '${python}' was not found; set KERNELCAD_CAD_PYTHON to a Python with build123d`
        : stderr.trim().split('\n').slice(-3).join(' | ') || error.message);
      reject(new Error(`build123d evaluation failed: ${detail}`));
    });
  });
}
