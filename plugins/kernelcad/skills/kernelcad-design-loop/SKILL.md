---
name: kernelcad-design-loop
description: Build or revise a CAD model with the hosted kernelCAD MCP. Write build123d Python, evaluate, verify and look at it until it is correct. Use for any "design / model / make a part" request when the kernelcad MCP server is connected.
---

# kernelCAD design loop

The hosted server runs the CAD kernel. Nothing needs to be installed locally.

## Loop

1. Write build123d Python (`from build123d import *`) and assign the finished
   part or assembly to `result`. Use `lookup_authoring_skill` for the workflow and
   `lookup_api` for a function you are unsure of.
2. Run `evaluate_script({ code, language: "build123d" })`. Fix the reported line
   and run it again until `ok: true`.
3. Look at it with `render_preview({ code, views: ["iso"] })`.
4. Check what matters for the request with `verify`: `check: "assembly"` for
   overlaps and loose parts, `"assembly-path"` for buildability, `"dfm"` for a
   process, `"load-capacity"` for strength.
5. For a purchased part use `find_part`, or `fetch_part` with its product page.
6. Show the result once with `open_in_studio`, then `export` if files are needed.
7. To have it made, call `price_part`. Call `order_part` only when the user asks.

## Rules

- When a result has `status: "running"`, call `get_job({ job_id })` and repeat
  until the finished result arrives. Do not start the work again.
- When a result has `status: "needs_file"`, give the user its `uploadUrl`, then
  call the same tool with the returned `asset` reference.
- Report the numbers the tools return. Do not describe geometry you have not evaluated.
- Older `.kcad.ts` projects stay readable. Write new work and edits in build123d.
