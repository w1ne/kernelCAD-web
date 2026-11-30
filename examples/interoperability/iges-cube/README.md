# IGES cube fixture

`cube-10x10mm.igs` is the real IGES test model distributed in the
`occt-import-js` 0.0.23 source package at
`test/testfiles/cube-10x10mm/Cube 10x10.igs`. Its global section identifies
the source as an Autodesk Inventor 2019 export and names Best Computer. The
fixture is retained unchanged so the importer test exercises an actual IGES
file, not a hand-written parser stub.

The package's OCCT translator returns six source faces and twelve triangles.
With the documented mm output unit, the measured box bounds are
`[-5, 0, -5]` to `[5, 10, 5]`, volume is `1000 mm³`, and area is `600 mm²`.
Those are fixture-specific measurements.

`import-cube.kcad.ts` shows the local API call and a through-hole boolean.
IGES import currently reconstructs a validated faceted B-rep from OCCT's
tessellation. It does not preserve analytic surfaces, source names, feature
history, or assembly relationships. Use STEP or BREP when those are needed.
