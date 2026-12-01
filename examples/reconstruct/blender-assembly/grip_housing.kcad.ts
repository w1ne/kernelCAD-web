// Assembly reconstructed from grip_housing.obj by mesh_to_features (assembly mode).
// 3 parts: 2 parametric, 1 mesh-fallback; assembly verdict partial (lowest volume IoU 0.9983 on knob, largest max deviation 0.010 mm on knob).
// Every part keeps the source frame: a parametric part ends with the transform
// back into it, a mesh-fallback part is the source facets. Params are prefixed
// with the part name. The relationships at the end are MEASURED, not mates:
// add connectors and mates where the design needs them.

// housing (source object 'Housing'): parametric — extrude body, volume IoU 0.9999, max deviation 0.006 mm.
const housing_length = param("housing_length", 70, { min: 17.5, max: 280 });
const housing_width = param("housing_width", 40, { min: 10, max: 160 });
const housing_height = param("housing_height", 25, { min: 6.25, max: 100 });
const housing_hole1Diameter = param("housing_hole1Diameter", 10, { min: 2.5, max: 40 }); // measured 9.996
const housing_hole2Diameter = param("housing_hole2Diameter", 5, { min: 1.25, max: 20 }); // measured 4.998
// knob (source object 'Knob'): parametric — revolve body, volume IoU 0.9983, max deviation 0.010 mm.
const knob_step1Height = param("knob_step1Height", 25, { min: 6.25, max: 100 });
const knob_step2Radius = param("knob_step2Radius", 8, { min: 2, max: 32 }); // measured 7.9968
const knob_step2Height = param("knob_step2Height", 4, { min: 1, max: 16 });
// grip (source object 'Grip'): mesh-fallback — no editable feature tree: part of the solid has no feature (best pass: failed, volume IoU 0.6482, max deviation 7.197 mm).
const fit1Clearance = param("fit1Clearance", 0.1, { min: 0, max: 1 }); // radial clearance of knob in housing.hole1Diameter

function housingShape() {
  const length = housing_length;
  const width = housing_width;
  const height = housing_height;
  const hole1Diameter = housing_hole1Diameter;
  const hole2Diameter = housing_hole2Diameter;

  // Block 1: rectangle profile, extruded z 0 → 25.
  const body = path()
    .moveTo(0, 0)
    .lineTo(length, 0)
    .lineTo(length, width)
    .lineTo(0, width)
    .close()
    .extrude(height);

  return body
    // hole1: axial bore at (20, 20, 25); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'Z' }, {
      at: [20, 20, height],
      diameter: hole1Diameter,
      depth: 'through',
      name: 'hole1',
    })
    // hole2: axial bore at (50, 20, 25); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'Z' }, {
      at: [50, 20, height],
      diameter: hole2Diameter,
      depth: 'through',
      name: 'hole2',
    })
    // Back into the mesh's frame.
    .translate(-35, -20, 0);
}

function knobShape() {
  const step1Radius = housing_hole1Diameter.divide(2).subtract(fit1Clearance); // fit1Clearance: follows housing.hole1Diameter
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

const asm = assembly("grip_housing");
asm.part("housing", housingShape());
asm.part("knob", knobShape());
asm.part("grip", await lib.fromSTL("./grip_housing.parts/grip.stl")); // faceted mesh, not editable features

// Measured relationships (not mates):
// - coaxial housing (hole Ø10) / knob (round Ø9.8): axis offset 0 mm, axial overlap 25 mm, radial clearance 0.1 mm.
// - coaxial housing (hole Ø10) / knob (round Ø16): axis offset 0 mm, axial overlap 0 mm.
// - planar-contact housing / knob: normal [0, 0, 1], gap 0 mm, footprint overlap 256 mm².
// - clearance housing / knob: min distance 0 mm.
// - clearance housing / grip: INTERFERENCE, overlap volume 72.07 mm³.
// - clearance knob / grip: min distance 41.759 mm.

return asm.model();
