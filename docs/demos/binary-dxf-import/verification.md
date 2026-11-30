# Verification

## Regression

Before binary decoding was added, this focused end-to-end test failed on the
real binary plate fixture. `lib.fromDXF` treated the binary sentinel as ASCII
and reported:

```text
KernelError: ... line 1: expected a DXF group code (an integer) but found 'AutoCAD Binary DXF'.
```

That test now imports the fixture, extrudes the plate and hole, subtracts the
hole, checks `isValidShape`, verifies the analytic volume, and checks all six
bounding-box limits.

Latest focused run:

```text
npx vitest run src/kernel/import/dxfBinary.test.ts src/modeling/parts/fromVectorFormats.test.ts
Test Files  2 passed (2)
     Tests  37 passed (37)
```

## Demo scope and measurements

The capture evaluates the checked-in `.kcad.ts` example with the local OCCT
backend, measures the resulting B-rep, verifies topology, and renders the
actual feature mesh into an H.264 video. The run reports no error diagnostics,
a valid solid, volume `1143.4513322353837 mm³`, and bounds `[0, 0, 0]` to
`[30, 20, 1.9999999999999998] mm`. See [verification.json](verification.json)
for input hashes and media probe details.

This verifies local replay and geometry only. It does not verify deployed
behavior, simulation results, or hardware acceptance.
