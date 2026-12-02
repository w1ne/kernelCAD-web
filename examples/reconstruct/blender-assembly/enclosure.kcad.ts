// Assembly reconstructed from enclosure.obj by mesh_to_features (assembly mode).
// 6 parts: 5 parametric, 1 mesh-fallback; assembly verdict partial (lowest volume IoU 0.9975 on base, largest max deviation 4.585 mm on base).
// Every part keeps the source frame: a parametric part ends with the transform
// back into it, a mesh-fallback part is the source facets. Params are prefixed
// with the part name. The relationships at the end are MEASURED, not mates:
// add connectors and mates where the design needs them.

// base (source object 'Base'): mesh-fallback — the rebuilt feature tree is approximate: volume IoU 0.9975 (needs >= 0.98), max deviation 4.585 mm (needs <= 0.250 mm).
// lid (source object 'Lid'): parametric — extrude body, volume IoU 1.0000, max deviation 0.002 mm.
const lid_length = param("lid_length", 80, { min: 20, max: 320 });
const lid_width = param("lid_width", 60, { min: 15, max: 240 });
const lid_thickness = param("lid_thickness", 4, { min: 1, max: 16 });
const lid_holes1Diameter = param("lid_holes1Diameter", 3.4, { min: 0.85, max: 13.6 }); // measured 3.3986
// screw1 (source object 'Screw1'): parametric — revolve body, volume IoU 0.9986, max deviation 0.004 mm.
const screw1_step1Height = param("screw1_step1Height", 20, { min: 5, max: 80 });
const screw1_step2Radius = param("screw1_step2Radius", 3, { min: 0.75, max: 12 }); // measured 2.9983
const screw1_step2Height = param("screw1_step2Height", 2, { min: 0.5, max: 8 });
// screw2 (source object 'Screw2'): parametric — revolve body, volume IoU 0.9986, max deviation 0.004 mm.
const screw2_step1Height = param("screw2_step1Height", 20, { min: 5, max: 80 });
const screw2_step2Radius = param("screw2_step2Radius", 3, { min: 0.75, max: 12 }); // measured 2.9988
const screw2_step2Height = param("screw2_step2Height", 2, { min: 0.5, max: 8 });
// screw3 (source object 'Screw3'): parametric — revolve body, volume IoU 0.9986, max deviation 0.004 mm.
const screw3_step1Height = param("screw3_step1Height", 20, { min: 5, max: 80 });
const screw3_step2Radius = param("screw3_step2Radius", 3, { min: 0.75, max: 12 }); // measured 2.9988
const screw3_step2Height = param("screw3_step2Height", 2, { min: 0.5, max: 8 });
// screw4 (source object 'Screw4'): parametric — revolve body, volume IoU 0.9986, max deviation 0.004 mm.
const screw4_step1Height = param("screw4_step1Height", 20, { min: 5, max: 80 });
const screw4_step2Radius = param("screw4_step2Radius", 3, { min: 0.75, max: 12 }); // measured 2.9983
const screw4_step2Height = param("screw4_step2Height", 2, { min: 0.5, max: 8 });
const fit1Clearance = param("fit1Clearance", 0.2, { min: 0, max: 2 }); // radial clearance of screw2 in lid.holes1Diameter
const fit2Clearance = param("fit2Clearance", 0.2, { min: 0, max: 2 }); // radial clearance of screw3 in lid.holes1Diameter
const fit3Clearance = param("fit3Clearance", 0.2, { min: 0, max: 2 }); // radial clearance of screw1 in lid.holes1Diameter
const fit4Clearance = param("fit4Clearance", 0.2, { min: 0, max: 2 }); // radial clearance of screw4 in lid.holes1Diameter

function lidShape() {
  const length = lid_length;
  const width = lid_width;
  const thickness = lid_thickness;
  const holes1Diameter = lid_holes1Diameter;

  // Block 1: rectangle profile, extruded z 0 → 4.
  const body = path()
    .moveTo(0, 0)
    .lineTo(length, 0)
    .lineTo(length, width)
    .lineTo(0, width)
    .close()
    .extrude(thickness);

  return body
    // holes1: axial 4 bores at (5, 5, 4) (75, 5, 4) (5, 55, 4) (75, 55, 4); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'Z' }, {
      at: [5, 5, thickness],
      diameter: holes1Diameter,
      depth: 'through',
      name: 'holes1_1',
    })
    .hole({ byNormal: 'Z' }, {
      at: [75, 5, thickness],
      diameter: holes1Diameter,
      depth: 'through',
      name: 'holes1_2',
    })
    .hole({ byNormal: 'Z' }, {
      at: [5, 55, thickness],
      diameter: holes1Diameter,
      depth: 'through',
      name: 'holes1_3',
    })
    .hole({ byNormal: 'Z' }, {
      at: [75, 55, thickness],
      diameter: holes1Diameter,
      depth: 'through',
      name: 'holes1_4',
    })
    // Back into the mesh's frame.
    .translate(-40, -30, 30);
}

function screw1Shape() {
  const step1Radius = lid_holes1Diameter.divide(2).subtract(fit3Clearance); // fit3Clearance: follows lid.holes1Diameter
  const step1Height = screw1_step1Height;
  const step2Radius = screw1_step2Radius;
  const step2Height = screw1_step2Height;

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
    .translate(-16.549, -39.7, 14)
    .rotate([0, 0, -1], 31.833654);
}

function screw2Shape() {
  const step1Radius = lid_holes1Diameter.divide(2).subtract(fit1Clearance); // fit1Clearance: follows lid.holes1Diameter
  const step1Height = screw2_step1Height;
  const step2Radius = screw2_step2Radius;
  const step2Height = screw2_step2Height;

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
    .translate(-42.922, 2.779, 14)
    .rotate([0, 0, -1], 31.833654);
}

function screw3Shape() {
  const step1Radius = lid_holes1Diameter.divide(2).subtract(fit2Clearance); // fit2Clearance: follows lid.holes1Diameter
  const step1Height = screw3_step1Height;
  const step2Radius = screw3_step2Radius;
  const step2Height = screw3_step2Height;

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
    .translate(42.922, -2.779, 14)
    .rotate([0, 0, -1], 31.833654);
}

function screw4Shape() {
  const step1Radius = lid_holes1Diameter.divide(2).subtract(fit4Clearance); // fit4Clearance: follows lid.holes1Diameter
  const step1Height = screw4_step1Height;
  const step2Radius = screw4_step2Radius;
  const step2Height = screw4_step2Height;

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
    .translate(16.549, 39.7, 14)
    .rotate([0, 0, -1], 31.833654);
}

const asm = assembly("enclosure");
asm.part("base", await lib.fromSTL("./enclosure.parts/base.stl")); // faceted mesh, not editable features
asm.part("lid", lidShape());
asm.part("screw1", screw1Shape());
asm.part("screw2", screw2Shape());
asm.part("screw3", screw3Shape());
asm.part("screw4", screw4Shape());

// Measured relationships (not mates):
// - coaxial base (hole Ø3.4) / lid (hole Ø3.4): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / lid (hole Ø3.4): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / lid (hole Ø3.4): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / lid (hole Ø3.4): axis offset 0 mm, axial overlap 0 mm.
// - planar-contact base / lid: normal [0, 0, 1], gap 0 mm, footprint overlap 4800 mm².
// - coaxial base (hole Ø3.4) / screw1 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / screw1 (round Ø2.998): axis offset 0 mm, axial overlap 16 mm, radial clearance 0.201 mm.
// - coaxial base (hole Ø3.4) / screw2 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / screw2 (round Ø2.999): axis offset 0 mm, axial overlap 16 mm, radial clearance 0.201 mm.
// - coaxial base (hole Ø3.4) / screw3 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / screw3 (round Ø2.999): axis offset 0 mm, axial overlap 16 mm, radial clearance 0.201 mm.
// - coaxial base (hole Ø3.4) / screw4 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial base (hole Ø3.4) / screw4 (round Ø2.998): axis offset 0 mm, axial overlap 16 mm, radial clearance 0.201 mm.
// - coaxial lid (hole Ø3.4) / screw1 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial lid (hole Ø3.4) / screw1 (round Ø2.998): axis offset 0 mm, axial overlap 4 mm, radial clearance 0.201 mm.
// - planar-contact lid / screw1: normal [0, 0, 1], gap 0 mm, footprint overlap 36 mm².
// - coaxial lid (hole Ø3.4) / screw2 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial lid (hole Ø3.4) / screw2 (round Ø2.999): axis offset 0 mm, axial overlap 4 mm, radial clearance 0.201 mm.
// - planar-contact lid / screw2: normal [0, 0, 1], gap 0 mm, footprint overlap 36 mm².
// - coaxial lid (hole Ø3.4) / screw3 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial lid (hole Ø3.4) / screw3 (round Ø2.999): axis offset 0 mm, axial overlap 4 mm, radial clearance 0.201 mm.
// - planar-contact lid / screw3: normal [0, 0, 1], gap 0 mm, footprint overlap 36 mm².
// - coaxial lid (hole Ø3.4) / screw4 (round Ø6): axis offset 0 mm, axial overlap 0 mm.
// - coaxial lid (hole Ø3.4) / screw4 (round Ø2.998): axis offset 0 mm, axial overlap 4 mm, radial clearance 0.201 mm.
// - planar-contact lid / screw4: normal [0, 0, 1], gap 0 mm, footprint overlap 36 mm².
// - clearance base / lid: min distance 0 mm.
// - clearance base / screw1: min distance 0.197 mm.
// - clearance base / screw2: min distance 0.198 mm.
// - clearance base / screw3: min distance 0.198 mm.
// - clearance base / screw4: min distance 0.197 mm.
// - clearance lid / screw1: min distance 0 mm.
// - clearance lid / screw2: min distance 0 mm.
// - clearance lid / screw3: min distance 0 mm.
// - clearance lid / screw4: min distance 0 mm.
// - clearance screw1 / screw2: min distance 44 mm.
// - clearance screw1 / screw3: min distance 64 mm.
// - clearance screw1 / screw4: min distance 80.022 mm.
// - clearance screw2 / screw3: min distance 80.024 mm.
// - clearance screw2 / screw4: min distance 64 mm.
// - clearance screw3 / screw4: min distance 44 mm.

return asm.model();
