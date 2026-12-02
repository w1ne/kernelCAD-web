// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/mcp/registry/meshReconstructTools.outputSchemas.ts
//
// Output schema for mesh_to_features, spread into TOOL_OUTPUT_SCHEMAS. Moved
// out of toolOutputSchemas.ts to keep that file under the 800-line cap.

import type { JSONSchemaObject } from '../toolOutputSchemas';

export const MESH_RECONSTRUCT_OUTPUT_SCHEMAS: Record<string, JSONSchemaObject> = {
  mesh_to_features: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      script: { type: 'string', description: 'The emitted, evaluable .kcad.ts source (success).' },
      ledger: {
        type: 'object',
        additionalProperties: true,
        description: 'AssumptionLedger { facts, unresolvedCount }; dimension fact ids equal the param names (success).',
      },
      fidelity: {
        type: 'object',
        properties: {
          maxDeviationMm: { type: 'number', description: 'Two-sided discrete Hausdorff distance, mesh vs reconstruction.' },
          rmsMm: { type: 'number', description: 'RMS of the sampled point-to-surface distances.' },
          volumeIoU: { type: 'number', description: 'Volume intersection-over-union by column ray casting.' },
          verdict: {
            type: 'string',
            enum: ['faithful', 'approximate', 'failed', 'partial'],
            description: 'faithful = IoU and deviation within thresholds, watertight mesh, nothing unmatched; approximate = IoU >= 0.85. Assembly mode: faithful when every part is parametric and faithful, else partial.',
          },
          thresholds: { type: 'object', additionalProperties: true, description: '{ minIoU, maxDeviationMm, approximateIoU } actually applied.' },
          pass: { type: 'number', description: 'Refinement pass whose script is returned.' },
        },
        required: ['maxDeviationMm', 'rmsMm', 'volumeIoU', 'verdict'],
        additionalProperties: true,
        description: 'Measured fidelity of the returned script (success). Assembly mode: the worst part (lowest IoU, largest deviation) plus parametricParts / meshFallbackParts / measuredParts; with measuredParts 0 the three numbers are 0 placeholders.',
      },
      mode: { type: 'string', enum: ['assembly'], description: 'Present (assembly) when the call ran with assembly: true.' },
      parts: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'Assembly mode: { name, sourceName, status: parametric | mesh-fallback, triangles, fidelity?, features?, reason?, stl?, diagnostics } per object.',
      },
      relationships: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'Assembly mode: measured coaxial (radialClearanceMm, negative = interference fit), planar-contact (gapMm, footprintOverlapMm2) and clearance (minDistanceMm, interference, overlapVolumeMm3) between part pairs. Not mates.',
      },
      fits: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'Assembly mode: shared clearance params linking a hole diameter param to a round part radius param.',
      },
      unmatchedRegions: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'Surface regions no emitted feature represents: { kind, reason, areaMm2, triangleCount, centroid, bbox }.',
      },
      features: { type: 'object', additionalProperties: true, description: 'Body kind, hole groups, cutouts, boolean remainders, params (success).' },
      mesh: { type: 'object', additionalProperties: true, description: 'Clean-up and watertightness report for the input mesh.' },
      reconstructedHoles: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Holes the B-rep hole detector finds on the reconstruction.' },
      passes: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Per-pass tolerances and measured fidelity.' },
      notRepresented: { type: 'array', items: { type: 'string' } },
      written: { type: 'object', additionalProperties: true, description: '{ script, ledger } paths when out was given.' },
      source: {
        type: 'object',
        additionalProperties: true,
        description: 'STEP input only: { format: step, solidCount, solid, mmPerFileUnit, tessellation: { linearMm, angularRad, triangles } }.',
      },
      error: { type: 'string', description: 'Failure message (failure).' },
      errorCode: { type: 'string' },
      diagnostics: { type: 'array', items: { type: 'object', additionalProperties: true } },
    },
    required: ['ok'],
    additionalProperties: true,
  },};
