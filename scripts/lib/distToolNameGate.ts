// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// scripts/lib/distToolNameGate.ts
//
// For every backtick-quoted identifier in every shipped SKILL.md +
// README.md + harness/*.md inside the dist tree, check it resolves in
// the live TOOL_REGISTRY (MCP tools) or the CLI program (commander
// subcommands). Drift here means the agent will call a tool that no
// longer exists — silently-broken-agent failure mode.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { TOOL_REGISTRY } from '../../src/agent/mcp/toolRegistry';

// CLI subcommands (kept in sync with src/agent/cli/index.ts).
const CLI_SUBCOMMANDS = new Set<string>([
  'animate',
  'cfd',
  'collab',
  'dfm',
  'evaluate',
  'export',
  'inspect',
  'install',
  'interference',
  'mcp',
  'parts',
  'print',
  'reconstruct',
  'render',
  'sandbox',
  'skill',
  'slicer',
  'stats',
  'telemetry',
  'validate',
]);

// Identifier-like patterns inside backticks. We only check patterns that
// look like a tool-or-command call:
//   `snake_case_name`              (MCP tool)
//   `kernelcad <subcommand> ...`   (CLI invocation)
//
// We deliberately ignore quoted strings that look like values (`M3`,
// `0.05`, hex colors, file paths, etc.) — they're identified by lack of
// an underscore AND lack of a `kernelcad ` prefix.
//
// Some snake_case identifiers appear legitimately in CAD prose: mate
// type values (`pin_slot`, `pin_slot`-like constraint names), example
// variable identifiers (`new_code`, `old_code`), parameter token names
// (`scale_mode`), etc. Allowlist them so the gate stays focused on
// drifted/renamed tool references.
const MCP_REF = /`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/g;
const CLI_REF = /`kernelcad\s+([a-z][a-z0-9-]*)/g;

// Known non-tool snake_case identifiers — values, parameter names,
// example variable identifiers that legitimately appear in CAD prose
// and would otherwise be flagged by the MCP-ref regex.
const NON_TOOL_ALLOWLIST = new Set<string>([
  // Mate type values (assembly mate type enumeration).
  'pin_slot',
  // Built-in connector names emitted by blockout_assembly.
  'bbox_center',
  'bbox_x_min',
  'bbox_x_max',
  'bbox_y_min',
  'bbox_y_max',
  'bbox_z_min',
  'bbox_z_max',
  // Example-variable identifiers used in code prose.
  'new_code',
  'old_code',
  // set_param's own input field name, referenced standalone in prose
  // (the tool name `set_param` itself DOES resolve).
  'new_value',
  // Common parameter names used in MCP tool signatures (documented
  // alongside tool names, not tool calls themselves).
  'feature_id',
  'publish_ready',
  'feature_count',
  'output_path',
  'byte_count',
  // export_model result field listing the companion mesh files written
  // next to robot-description exports (documented alongside the real
  // export_model tool name, which DOES resolve — a field, not a call).
  'mesh_files',
  // export result field listing the per-part DXF files of a multi-part
  // dxf export (a field, not a call).
  'part_files',
  // export result field carrying the svg-drawing placement report.
  'drawing_report',
  // dfm_review injection-molding option names (options, not calls).
  'pull_direction',
  'max_wall_ratio',
  // sourcing metadata fields in SKILL.md documentation
  'buy_url',
  // export geometry-quality gate threshold options (option names, not calls).
  'tiny_face_area_mm2',
  'short_edge_length_mm',
  // export result field carrying slicer estimates, not an MCP tool call.
  'gcode_stats',
  'binding_name',
  'curve_bindings',
  'chain_anchor',
  'spine_binding',
  'profile_binding',
  'section_sketch_ids',
  // Sketch / scale modes.
  'scale_mode',
  'snake_case', // appears literally in prose about naming convention
  // Common type-like tokens.
  'shape_info',
  // Kinematic-tool parameter names (documented alongside the real tool
  // names check_swept_collision / check_reachable / check_load_capacity,
  // which DO resolve in the registry — these are their params, not calls).
  'collision_tolerance_mm3',
  'tip_link',
  'target_position',
  'target_orientation',
  'prefer_solver',
  'max_iterations',
  'safety_factor_threshold',
  // check_static_hold / verify({ check: 'static-hold' }) parameter names
  // (documented alongside the real verify tool name, which DOES resolve —
  // these are its check-specific params, not tool calls).
  'min_torque_margin_pct',
  'range_samples',
  // verify({ check: 'clearance-range' }) planned-clearance parameter
  // (a param of the real verify tool, not a tool call).
  'min_clearance_mm',
  // Referenced in sdformat prose only to state it does NOT exist as a tool
  // ("There is no separate `validate_sdf` MCP tool") — not a tool call.
  'validate_sdf',
  // capture_animation tool parameters / envelope fields (documented
  // alongside the real capture_animation tool name, which DOES resolve —
  // these are its params/result fields, not tool calls).
  'frames_dir',
  'verify_every',
  'verify_skipped',
  'failure_kind',
  // render_preview tool parameters (documented alongside the real
  // render_preview tool name, which DOES resolve — params, not calls).
  'out_dir',
  'base_url',
  // run_cfd outlet patch names and output-folder parameter (kernelcad-cfd skill).
  'outlet_1',
  'outlet_2',
  'output_dir',
  // import_step inline-bytes argument (named in the sandbox-mode notes).
  'content_base64',
  'screenshot_timeout_ms',
  // Hosted-product tool that lives in kernelCAD-server's registry, not the
  // local TOOL_REGISTRY — referenced in prose to redirect hosted/remote
  // clients ("hosted clients should use `open_in_studio` instead") and in
  // the one-viewer-per-response rule (`get_project` is hosted-only too).
  'open_in_studio',
  'get_project',
  // add_surface({ kind: 'trim'|'sew'|'draft' }) parameter names documented
  // in kernelcad-mcp/SKILL.md alongside the real add_surface tool name,
  // which DOES resolve in the registry — these are its input fields.
  'surface_binding',
  'by_binding',
  'surface_bindings',
  'target_binding',
  'neutral_plane',
  'pull_dir',
  'angle_deg',
  'require_closed',
  // send_to_printer / kernelcad print send parameter names (documented
  // alongside the real send_to_printer tool name and the print CLI
  // subcommand, which DO resolve — these are input fields, not calls).
  'dry_run',
  'access_code',
  // Field names documented in kernelcad-mcp SKILL.md (not tool names).
  'model_generation',
  'cutout_hints',
  'bbox_mm',
  'not_checked',
  'from_pos_mm',
  'to_pos_mm',
  'assembly_order',
  'sheets_rows',
  // load_scan_reference / fit_model_to_scan result and option fields
  // (documented alongside those tool names, which DO resolve — fields, not calls).
  'point_count',
  'max_points',
  'binary_big_endian',
  'translate_mm',
  'clearance_mm',
]);

export interface ToolNameHit {
  file: string;
  line: number;
  match: string;
}
export interface ToolNameResult {
  ok: boolean;
  hits: ToolNameHit[];
}

export function runToolNameGate({
  outDir,
}: {
  outDir: string;
  /** Reserved for future use (e.g., loading TOOL_REGISTRY from a snapshot file rather than in-process). */
  repoRoot: string;
}): ToolNameResult {
  const mcpNames = new Set(TOOL_REGISTRY.map((e) => e.definition.name));
  const hits: ToolNameHit[] = [];
  walk(outDir, outDir, hits, mcpNames);
  return { ok: hits.length === 0, hits };
}

function walk(
  root: string,
  dir: string,
  out: ToolNameHit[],
  mcpNames: Set<string>,
): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      walk(root, join(dir, entry.name), out, mcpNames);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!/\.md$/i.test(entry.name)) continue;
    const abs = join(dir, entry.name);
    const src = readFileSync(abs, 'utf8');
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      // MCP tool references.
      let m: RegExpExecArray | null;
      MCP_REF.lastIndex = 0;
      while ((m = MCP_REF.exec(lines[i])) !== null) {
        if (!mcpNames.has(m[1]) && !NON_TOOL_ALLOWLIST.has(m[1])) {
          out.push({
            file: relative(root, abs).split(/[\\/]/).join('/'),
            line: i + 1,
            match: m[1],
          });
        }
      }
      // CLI subcommand references.
      CLI_REF.lastIndex = 0;
      while ((m = CLI_REF.exec(lines[i])) !== null) {
        if (!CLI_SUBCOMMANDS.has(m[1])) {
          out.push({
            file: relative(root, abs).split(/[\\/]/).join('/'),
            line: i + 1,
            match: `kernelcad ${m[1]}`,
          });
        }
      }
    }
  }
}
