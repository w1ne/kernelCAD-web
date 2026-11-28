# Sealed cavity in a 3MF mesh

`import.kcad.ts` imports the fixture with `lib.from3MF` and cuts a 2 mm axial
bore. `make-fixture.mjs` adds a 4 mm inward-wound cube shell to the generic 10
mm cube in `docs/demos/3mf-resource-ids/generic-cube.3mf`. The resulting mesh
has a 3 mm wall and a sealed cavity.

Generate the fixture from the repository root:

```bash
node examples/interoperability/3mf-sealed-cavity/make-fixture.mjs
```

The local API and OCCT capture measures 936 mm³, one valid solid and two shells.
A through-bore removes `6π mm³` of wall material. The exact replay, cutaway
render, validity checks and limitations are recorded in
[`docs/demos/from3mf-sealed-cavity/`](../../../docs/demos/from3mf-sealed-cavity/README.md).

The importer does not reconstruct analytic surfaces or feature history.
Shell-to-shell triangle intersections are not separately tested; see the
[3MF import guide](../../../docs/guide/import-3mf-mesh.md) for the supported
arrangements and refusal cases.
