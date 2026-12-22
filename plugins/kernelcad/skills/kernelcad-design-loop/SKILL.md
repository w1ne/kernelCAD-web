---
name: kernelcad-design-loop
description: Build or revise a CAD model with the hosted kernelCAD MCP — write build123d Python, evaluate, check, show it in 3D, then export or quote making it. Use for any "design / model / make a part" request when the kernelcad MCP server is connected.
---

# kernelCAD design loop (hosted MCP)

The `kernelcad` MCP server (https://mcp.kernelcad.com/mcp) runs the OpenCASCADE
kernel for you. Nothing needs to be installed locally. Discover the live tool
list from the server; tool availability depends on whether the user is signed in.

## Loop

1. Read the short authoring guide: `lookup_authoring_skill({ query: "build123d" })`.
   For purchased parts and enclosures use `query: "purchased assembly"`.
2. Write build123d Python (mm, Z-up). Start with `from build123d import *`, use
   `param(name, default, min=..., max=...)` for dimensions, and call
   `emit_part(name, shape)` for each body. New `.kcad.ts` scripts are refused;
   saved `.kcad.ts` projects still open and evaluate.
3. Run `evaluate_script({ code })`. On failure, fix the Python error at the
   reported line and evaluate again. `lookup_diagnostics({})` explains any
   diagnostic code. A dry run is not evidence that the solid builds.
4. Check what the request needs. For printing or machining, call `dfm_review`
   with the process. For assemblies, call
   `verify({ check: "assembly", language: "build123d", code })`; add
   `check: "physics"` or `"assembly-path"` when parts move or must be installed.
   Fix failures before showing the model.
5. Show the result once with `open_in_studio({ code, title })`
   (see `kernelcad-studio-paint`), then export (see `kernelcad-export`).
6. When the user wants the part made, get a real price with `price_part`.
   Call `order_part` only when the user asks to order: it opens a checkout.

## Rules

- Report the numbers the tools return (volumes, bbox, diagnostics); do not
  describe geometry you have not evaluated.
- Keep the source as the deliverable: give the user the final Python.
- If a tool says sign-in is required, tell the user to complete the OAuth
  prompt their client shows for the `kernelcad` server.
