// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const arm = assembly('hinge-stop');
const hinge = {
  type: 'axis' as const,
  origin: { kind: 'vec3' as const, value: [10, 10, 8] as [number, number, number] },
  axis: [0, 0, 1] as [number, number, number],
};
const pinSeat = { type: 'frame' as const, origin: { kind: 'vec3' as const, value: [42.34, 23.39, 0] as [number, number, number] } };
const basePlate = box(52, 52, 4).translate(0, 0, -4)
  .union(box(20, 20, 8.2).translate(0, 0, -0.2))
  .union(box(8, 8, 20.2).translate(28, 28, -0.2));
arm.part('base', basePlate).connector('hinge', hinge).connector('pinSeat', pinSeat);
arm.part('bar', box(40, 6, 6).translate(10, 7, 8)).connector('hinge', hinge);
arm.part('pin', box(1, 1, 14).translate(41.84, 22.89, 0)).connector('seat', pinSeat);
arm.mate('swing', 'base.hinge', 'bar.hinge', 'revolute', { pose: 0, limitsDeg: [0, 15] });
arm.mate('pin-seat', 'base.pinSeat', 'pin.seat', 'fastened');
return arm.model();
