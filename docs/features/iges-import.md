# Importing IGES geometry

Use `lib.fromIGES(path, opts?)` in a local `.kcad.ts` script to read an `.igs`
or `.iges` file. The importer translates the IGES geometry through OCCT,
converts the output coordinates to millimetres, sews the triangles into
topology, and returns a `Shape` only when the result forms a closed,
consistently oriented, valid solid. The result supports KernelCAD booleans,
volume, bounds, mass properties and solid export.

```ts
const part = await lib.fromIGES('./housing.igs', {
  linearDeflectionMm: 0.05,
  angularDeflectionRad: 0.5,
});
return part;
```

This path rebuilds a **faceted B-rep** from the translated triangles. It does
not preserve analytic IGES surfaces, source feature history, names, PMI or
assembly relationships. Operations that need analytic faces, such as reliable
fillets on source cylinders or canonical face queries, may differ from the
original CAD model. Prefer `lib.fromSTEP` or `lib.fromBREP` when exact analytic
geometry is available.

`tolerance` (default `1e-6` mm) controls vertex welding. `maxTriangles`
(default `200000`) limits B-rep sewing after OCCT tessellation has completed.
`linearDeflectionMm` (default `0.05`) is the absolute chord deflection in mm;
`angularDeflectionRad` (default `0.5`) is the angular deflection in radians.
The importer refuses empty or unsupported input, excessive tessellation,
open/non-manifold geometry and inward-facing shells with `KernelError`
diagnostics. It does not add an MCP tool.

The fixture and runnable example are in
[`examples/interoperability/iges-cube/`](../../examples/interoperability/iges-cube/).
The measured demo bundle is linked in
[`docs/demos/fromiges-cube/`](../demos/fromiges-cube/README.md).
