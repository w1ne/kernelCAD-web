// Assembly reconstructed from grip_housing.obj by mesh_to_features (assembly mode).
// 3 parts: 1 parametric, 2 mesh-fallback; assembly verdict partial (lowest volume IoU 0.9983 on knob, largest max deviation 0.434 mm on housing).
// Every part keeps the source frame: a parametric part ends with the transform
// back into it, a mesh-fallback part is the source facets. Params are prefixed
// with the part name. The relationships at the end are MEASURED, not mates:
// add connectors and mates where the design needs them.

// housing (source object 'Housing'): mesh-fallback — the rebuilt feature tree is approximate: volume IoU 0.9985 (needs >= 0.98), max deviation 0.434 mm (needs <= 0.250 mm).
// knob (source object 'Knob'): parametric — revolve body, volume IoU 0.9983, max deviation 0.010 mm.
const knob_step1Radius = param('knob_step1Radius', 4.9, { min: 1.225, max: 19.6 }); // measured 4.8972
const knob_step1Height = param('knob_step1Height', 25, { min: 6.25, max: 100 });
const knob_step2Radius = param('knob_step2Radius', 8, { min: 2, max: 32 }); // measured 7.9968
const knob_step2Height = param('knob_step2Height', 4, { min: 1, max: 16 });
// grip (source object 'Grip'): mesh-fallback — no editable feature tree: part of the solid has no feature (best pass: failed, volume IoU 0.6482, max deviation 7.197 mm).

function knobShape() {
  const step1Radius = knob_step1Radius;
  const step1Height = knob_step1Height;
  const step2Radius = knob_step2Radius;
  const step2Height = knob_step2Height;

  const z2 = step1Height.add(step2Height);
  // Turned profile (radius, height) revolved about Z.
  const body = path()
    .moveTo(0, 0)
    .lineTo(step1Radius, 0)
    .lineTo(step1Radius, step1Height)
    .lineTo(step2Radius, step1Height)
    .lineTo(step2Radius, z2)
    .lineTo(0, z2)
    .close()
    .revolve();

  return body
    // Back into the mesh's frame.
    .translate(-15, 0, 0);
}

const asm = assembly('grip_housing');
asm.part('housing', await lib.fromSTL('./grip_housing.parts/housing.stl')); // faceted mesh, not editable features
asm.part('knob', knobShape());
asm.part('grip', await lib.fromSTL('./grip_housing.parts/grip.stl')); // faceted mesh, not editable features

// Measured relationships (not mates):
// - coaxial housing (hole Ø10) / knob (round Ø9.8): axis offset 0 mm, axial overlap 25 mm, radial clearance 0.1 mm.
// - coaxial housing (hole Ø10) / knob (round Ø16): axis offset 0 mm, axial overlap 0 mm.
// - planar-contact housing / knob: normal [0, 0, 1], gap 0 mm, footprint overlap 256 mm².
// - clearance housing / knob: min distance 0 mm.
// - clearance housing / grip: INTERFERENCE, overlap volume 72.07 mm³.
// - clearance knob / grip: min distance 41.759 mm.

return asm.model();
