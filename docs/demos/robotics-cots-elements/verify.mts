// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { evaluateScriptTool } from '../../../src/agent/mcp/tools/evaluateScript';
import { reviewCadTool } from '../../../src/agent/mcp/tools/reviewCad';

const source = 'examples/parts/robotics-cots-assembly.kcad.ts';
const sourceSha256 = createHash('sha256').update(await readFile(source)).digest('hex');
const evaluation = await evaluateScriptTool({ file: source });
if (!evaluation.ok) throw new Error(`evaluate_script failed: ${JSON.stringify(evaluation.diagnostics)}`);

const review = await reviewCadTool({ file: source, includeInterference: true });
if (!review.ok) throw new Error(`review_cad failed: ${JSON.stringify(review.diagnostics)}`);
const reviewErrors = review.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
if (reviewErrors.length > 0) throw new Error(`review_cad has errors: ${JSON.stringify(reviewErrors)}`);
const interferencePairs = review.poseEnvelope?.interferencePairs ?? [];
if (interferencePairs.length > 0) throw new Error(`review_cad found clashes: ${JSON.stringify(interferencePairs)}`);

const evidence = {
  checkedAt: new Date().toISOString(),
  source,
  sourceSha256,
  evaluation: {
    ok: evaluation.ok,
    parts: evaluation.parts,
    diagnostics: evaluation.diagnostics,
  },
  review: {
    ok: review.ok,
    diagnostics: review.diagnostics,
    diagnosticCounts: {
      errors: reviewErrors.length,
      info: review.diagnostics.filter((diagnostic) => diagnostic.severity === 'info').length,
    },
    poseEnvelope: {
      diagnostics: review.poseEnvelope?.diagnostics ?? [],
      interferencePairs,
    },
  },
  scope: 'Local KernelCAD evaluation and review of the committed robotics COTS example. This is not a deployed-platform capture, hardware test, or manufacturing acceptance.',
};

await writeFile('docs/demos/robotics-cots-elements/verification.json', `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, parts: evaluation.parts, diagnostics: evaluation.diagnostics.length,
  interferencePairs: evidence.review.poseEnvelope.interferencePairs.length }));
