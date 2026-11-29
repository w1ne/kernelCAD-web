# Closed PLY L-bracket fixture

[`l-bracket.ply`](./l-bracket.ply) is a hand-written ASCII PLY 1.0 mesh with
12 vertices and 8 polygon faces. Its non-convex caps and six quad sides define
a 40 × 30 × 5 mm L bracket with 3000 mm³ volume. The fixture includes scalar
colour and material properties; `lib.fromPLY` ignores those attributes when
building geometry.

See the [PLY import guide](../../../docs/guide/import-ply-mesh.md) and the
[replay bundle](../../../docs/demos/fromply-l-bracket/README.md).
