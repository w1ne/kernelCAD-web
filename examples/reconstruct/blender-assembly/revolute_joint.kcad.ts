// Assembly reconstructed from revolute_joint.obj by mesh_to_features (assembly mode).
// 3 parts: 3 parametric, 0 mesh-fallback; assembly verdict faithful (lowest volume IoU 0.9985 on pin, largest max deviation 0.004 mm on pin).
// Every part keeps the source frame: a parametric part ends with the transform
// back into it, a mesh-fallback part is the source facets. Params are prefixed
// with the part name. The relationships at the end are MEASURED, not mates:
// add connectors and mates where the design needs them.

// clevisBracket (source object 'ClevisBracket'): parametric — extrude body, volume IoU 1.0000, max deviation 0.004 mm.
const clevisBracke_length = param("clevisBracke_length", 40, { min: 10, max: 160 });
const clevisBracke_profileX1 = param("clevisBracke_profileX1", 6, { min: 1.5, max: 24 });
const clevisBracke_profileX2 = param("clevisBracke_profileX2", 34, { min: 8.5, max: 136 });
const clevisBracke_width = param("clevisBracke_width", 36, { min: 9, max: 144 });
const clevisBracke_profileY1 = param("clevisBracke_profileY1", 30, { min: 7.5, max: 120 });
const clevisBracke_height = param("clevisBracke_height", 30, { min: 7.5, max: 120 });
const clevisBracke_crossHole1Diameter = param("clevisBracke_crossHole1Diameter", 6.2, { min: 1.55, max: 24.8 });
const clevisBracke_crossHole1Depth = param("clevisBracke_crossHole1Depth", 40, { min: 10, max: 160 });
const clevisBracke_crossHoles2Diameter = param("clevisBracke_crossHoles2Diameter", 5, { min: 1.25, max: 20 });
// link (source object 'Link'): parametric — extrude body, volume IoU 0.9999, max deviation 0.004 mm.
const link_length = param("link_length", 27, { min: 6.75, max: 108 });
const link_width = param("link_width", 52, { min: 13, max: 208 });
const link_height = param("link_height", 16, { min: 4, max: 64 });
// pin (source object 'Pin'): parametric — revolve body, volume IoU 0.9985, max deviation 0.004 mm.
const pin_height = param("pin_height", 50, { min: 12.5, max: 200 });
const fit1Clearance = param("fit1Clearance", 0.1, { min: 0, max: 1 }); // radial clearance of pin in clevisBracket.crossHole1Diameter
const fit2Clearance = param("fit2Clearance", 0.1, { min: 0, max: 1 }); // radial clearance of pin in link.crossHole1Diameter, link.crossHole1Diameter follows pin.radius

function clevisBracketShape() {
  const length = clevisBracke_length;
  const profileX1 = clevisBracke_profileX1;
  const profileX2 = clevisBracke_profileX2;
  const width = clevisBracke_width;
  const profileY1 = clevisBracke_profileY1;
  const height = clevisBracke_height;
  const crossHole1Diameter = clevisBracke_crossHole1Diameter;
  const crossHole1Depth = clevisBracke_crossHole1Depth;
  const crossHoles2Diameter = clevisBracke_crossHoles2Diameter;

  // Block 1: rectilinear profile, extruded z 0 → 30.
  const body = path()
    .moveTo(0, 0)
    .lineTo(profileX1, 0)
    .lineTo(profileX1, profileY1)
    .lineTo(profileX2, profileY1)
    .lineTo(profileX2, 0)
    .lineTo(length, 0)
    .lineTo(length, width)
    .lineTo(0, width)
    .close()
    .extrude(height);

  return body
    // crossHole1: cross (X) bore at (40, 10, 15); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'X' }, {
      at: [length, 10, 15],
      diameter: crossHole1Diameter,
      depth: crossHole1Depth.add(length).subtract(40),
      name: 'crossHole1',
    })
    // crossHoles2: cross (Y) 2 bores at (20, 36, 7) (20, 36, 23); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'Y' }, {
      at: [20, width, 7],
      diameter: crossHoles2Diameter,
      depth: 'through',
      name: 'crossHoles2_1',
    })
    .hole({ byNormal: 'Y' }, {
      at: [20, width, 23],
      diameter: crossHoles2Diameter,
      depth: 'through',
      name: 'crossHoles2_2',
    })
    // Back into the mesh's frame.
    .translate(-20, -36, -15)
    .rotate([-1, 0, 0], 90);
}

function linkShape() {
  const length = link_length;
  const width = link_width;
  const height = link_height;
  const crossHole1Diameter = clevisBracke_crossHole1Diameter.divide(2).subtract(fit1Clearance).add(fit2Clearance).multiply(2); // fit2Clearance: follows pin.radius

  // Block 1: rectangle profile, extruded z 0 → 16.
  const body = path()
    .moveTo(0, 0)
    .lineTo(length, 0)
    .lineTo(length, width)
    .lineTo(0, width)
    .close()
    .extrude(height);

  return body
    // crossHole1: cross (X) bore at (27, 44, 8); `at` is from the profile origin, so outer-dimension edits keep the bore in place.
    .hole({ byNormal: 'X' }, {
      at: [length, 44, 8],
      diameter: crossHole1Diameter,
      depth: 'through',
      name: 'crossHole1',
    })
    // Back into the mesh's frame.
    .translate(-13.5, -70, -8)
    .rotate([-1, 0, 0], 90);
}

function pinShape() {
  const radius = clevisBracke_crossHole1Diameter.divide(2).subtract(fit1Clearance); // fit1Clearance: follows clevisBracket.crossHole1Diameter
  const height = pin_height;

  // Turned profile (radius, height) revolved about Z.
  const body = path()
    .moveTo(0, 0)
    .lineTo(radius, 0)
    .lineTo(radius, height)
    .lineTo(0, height)
    .close()
    .revolve();

  return body
    // Back into the mesh's frame.
    .translate(18.385, 18.385, -25)
    .rotate([0.678598, 0.281085, 0.678598], 148.600285);
}

const asm = assembly("revolute_joint");
asm.part("clevisBracket", clevisBracketShape());
asm.part("link", linkShape());
asm.part("pin", pinShape());

// Measured relationships (not mates):
// - coaxial clevisBracket (hole Ø6.2) / link (hole Ø6.2): axis offset 0 mm, axial overlap 27 mm.
// - coaxial clevisBracket (hole Ø6.2) / pin (round Ø5.998): axis offset 0 mm, axial overlap 40 mm, radial clearance 0.101 mm.
// - coaxial link (hole Ø6.2) / pin (round Ø5.998): axis offset 0 mm, axial overlap 27 mm, radial clearance 0.101 mm.
// - clearance clevisBracket / link: min distance 0.5 mm.
// - clearance clevisBracket / pin: min distance 0.1 mm.
// - clearance link / pin: min distance 0.1 mm.

return asm.model();
