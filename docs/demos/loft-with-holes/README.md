# Loft sections that carry holes

A loft section is one outer loop plus any hole loops, the same profile the
sketch booleans produce. Before this change the single-wire OCCT loft failed
with `first.loftWith is not a function`, because replicad lifts a multi-loop
drawing to several sketches. The outer loops now loft into the wall and each
matching hole loop lofts into a through-cutter that is subtracted.

The [MP4](demo.mp4) shows the actual example model and a rotating render of
the lowered B-rep. The [poster](poster.png), [capture source](capture-demo.mts),
[settings](settings.json), and [verification evidence](verification.json) are
kept with the bundle. The model source is
[tapered-tube-loft.kcad.ts](../../../examples/curves-surfacing/tapered-tube-loft.kcad.ts).

## Reproduce

From the repository root, with project dependencies and FFmpeg installed:

```sh
npx tsx docs/demos/loft-with-holes/capture-demo.mts
npx vitest run tests/unit/backends/occt/loftWithHoles.test.ts
```

The example lofts a R18/R14 annular section to an R10/R6 annular section over
40 mm. The capture checks that OCCT accepts the B-rep as one valid solid and
that its wall volume equals the analytic `3840π = 12 063.7158 mm³`
(outer frustum minus bore frustum).

Holes are paired by position across sections, not by the reader's raw loop
order, because the 2D boolean reader can return two holes in either order.
Sections must carry the same loop count; a mismatch, a point termination, or
a hole that removes no material fails with a named diagnostic instead of a
silently wrong solid. Rail-guided lofts still reject holed sections.

This is local geometry validation. It does not show deployment, simulation,
physical manufacturing, or hardware acceptance.
