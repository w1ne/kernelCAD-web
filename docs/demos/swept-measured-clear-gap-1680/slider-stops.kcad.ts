// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const rig = assembly('slider-stop-test');
const guide = { type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 4, 4] as [number, number, number] }, axis: [1, 0, 0] as [number, number, number] };
const stopSeat = { type: 'frame' as const, origin: { kind: 'vec3' as const, value: [20, 7, 4] as [number, number, number] } };

// Two stops in one rail body, with a second stop on the other side of the guide.
rig.part('rail', box(38, 10, 4).translate(-4, 0, 0)
  .union(box(2, 4, 4.2).translate(-1, 0, 3.8))
  .union(box(2, 4, 4.2).translate(14, 0, 3.8)))
  .connector('guide', guide).connector('seat', stopSeat);
rig.part('slider', box(2, 8, 4).translate(0, 0, 4)).connector('guide', guide);
rig.part('side-stop', box(20, 2, 4).translate(13, 6, 4)).connector('seat', stopSeat);
rig.mate('slide', 'rail.guide', 'slider.guide', 'prismatic', { pose: 7.5, limitsMm: [0, 30] });
rig.mate('side-stop-seat', 'rail.seat', 'side-stop.seat', 'fastened');
return rig.model();
