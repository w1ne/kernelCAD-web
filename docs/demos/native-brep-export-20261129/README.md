# Native BREP export and read-back

[demo.mp4](./demo.mp4) shows a two-hole motor-mount plate exported through
kernelCAD's local Node API as an OCCT BREP file, then re-imported for geometric
checks. The model source is [`motor-mount-plate.source.txt`](./motor-mount-plate.source.txt).

## Replay and verification

- Capture invocation: `node --import tsx docs/demos/native-brep-export-20261129/capture-demo.mts`
- Video invocation: `python3 docs/demos/native-brep-export-20261129/make-video.py`
- Exported file: [`motor-mount-plate.brep`](./motor-mount-plate.brep)
- Geometry rendered in the video: [`geometry.json`](./geometry.json), read from the imported BREP
- Measurements and source hashes: [`evidence.json`](./evidence.json)
- Video settings, hash and inspection record: [`video-evidence.json`](./video-evidence.json)
- Poster: [`poster.png`](./poster.png)
- Inspected three-stage contact sheet: [`video-contact-sheet.png`](./video-contact-sheet.png)

The capture checks OCCT topology validity, volume, surface area, face count and
bounds after re-import. It is local API replay and read-back; another CAD
system did not open the file. BREP carries exact geometry and topology, not
assembly names, colours, mates or product structure. Use STEP for exchange
with other CAD systems. No deployed behavior, simulation, or hardware
acceptance is shown.
