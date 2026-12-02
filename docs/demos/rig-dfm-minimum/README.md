# Explicit FDM wall requirement and finite GLB joint limits

This local demonstration executes `dfm_review` against the same 20 × 20 × 1.15 mm plate, first with the default 0.4 mm nozzle and then with an explicit 2 mm wall requirement. The effective limit changes from 0.8 mm to 2 mm; the recorded wall check changes from pass to fail. A requested minimum below the two-nozzle floor cannot reduce the effective requirement.

The hinge sequence exports the existing `glb-rig-hinge.kcad.ts` example. Its local joint range remains −35° to 75° relative to the exported pose. The accompanying invalid-input probe confirms that an unresolved numeric limit raises a named error instead of being serialized as JSON `null`.

## Evidence and scope

- `run.ts`: actual local tool calls, CAD exports and rejection probe.
- `verification.json`: recorded outputs, invocations, source, asset hashes and execution scope.
- `plate.glb`, `hinge.glb`: regenerated native CAD exports rendered in the demonstration.
- `render_replay.py`: deterministic frame layout and MP4 encoding settings.
- `demo.mp4`: 20 seconds, H.264, 1280 × 720, 30 fps. This is a labeled replay of recorded local results, not a browser or deployed-service recording.
- `poster.png`: explicit 2 mm requirement frame.

All three generated frames were inspected. The measured wall, effective limit and verdict are visible beside the CAD geometry. No print, hardware, strength or production-deployment acceptance is claimed.

## Reproduce

From the repository root with its Node dependencies installed:

```sh
npx tsx docs/demos/rig-dfm-minimum/run.ts
python docs/demos/rig-dfm-minimum/render_replay.py
```

The renderer requires Python packages `numpy`, `matplotlib`, and `vtk`, plus `ffmpeg` on PATH. It reads the exact exported GLBs and recorded JSON; it does not invent measurement or verdict values. Rendering also produces three PNG frames and the FFmpeg concat input file beside the script.

## Verification

```sh
npx vitest run tests/unit/dfm/dfmReviewWallRequirement.test.ts tests/unit/kernel/export/rigHierarchy.test.ts tests/integration/kernel/export/glbRigDemoCapture.test.ts --maxWorkers=1
```

Recorded on 2 December 2026: 16 tests passed across 3 files. CLI TypeScript checking was attempted; this checkout uses an existing dependency installation that lacks the already-declared `koffi` package, so that check stops at the unchanged `src/kernel/import/stepBundleWriter.ts` import. No TypeScript source error was reported for the changed files.
