// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// The Ø5.8 pin starts at the floor of a Ø6 bore, 10 mm inside the +X face.
const block = box(40, 36, 30)
  .hole({ byNormal: 'X', atX: 40 }, { at: [40, 10, 15], diameter: 6, depth: 10 });
const pin = cylinder(16, 2.9).rotate([0, 1, 0], 90).translate(30, 10, 15);
const fixture = assembly('blind-bore-seat');
fixture.part('Block', block);
fixture.part('Pin', pin);
return fixture.model();
