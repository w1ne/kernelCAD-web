---
name: kernelcad-export
description: Export a kernelCAD model to STEP, STL, 3MF, GLB, DXF or a PDF drawing through the hosted MCP, and check it before handing it over. Use when the user asks for a file to print, machine, simulate or import into other CAD.
---

# Export

- Whole model: `export({ target: "model", code, format })`. Use `step` for other
  CAD systems and machining, `stl` or `3mf` for printing, `glb` for viewing and
  `dxf` for flat cutting.
- Drawing: `export({ target: "model", code, format: "pdf-drawing" })`.
- Before a print export, run `inspect({ of: "part-stats", code })`. For a bill of
  materials, run `inspect({ of: "bom", code })`.
- If the result has `status: "running"`, call `get_job({ job_id })` until it is done.
- Give the user the returned download link and name the format and units.
- Keep verification on. Pass `no_verify: true` only when the user asks for it.
