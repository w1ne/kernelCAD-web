# Closed OBJ L-bracket

`l-bracket.obj` is a hand-written Wavefront OBJ: a 40 x 30 mm L profile with
10 mm legs, 5 mm thick. Its two caps are non-convex hexagons and its six sides
are quads. It uses `mtllib`, `o`, `usemtl`, `s`, `vt`, `vn`, the `v`, `v/vt`,
`v//vn` and `v/vt/vn` face forms, a negative-index face and a `\` line
continuation. The top cap starts at (40, 0, 5), where a fan triangulation would
fold outside the L.

`lib.fromOBJ('./l-bracket.obj')` imports it as one valid solid of 3000 mm³ and
1900 mm². The replay, render and limits are in
[`docs/demos/fromobj-l-bracket/`](../../../docs/demos/fromobj-l-bracket/README.md).
