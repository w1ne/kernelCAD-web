// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

// A stop on the input arm triggers refinement. The output arm turns 360°
// between coarse samples and strikes its own stop halfway through the turn.
const rig = assembly('Coupled rotary stop test');
const base = rig.part('base', box(80, 40, 4).translate(-20, -20, -4).finish('aluminum-6061'));
const origin = (value: [number, number, number]) => ({ kind: 'vec3' as const, value });

function rotaryArm(name: string, x: number, limit: number, color: string) {
  const arm = rig.part(name, box(18, 3, 4).translate(-2, -1.5, 0).finish('nylon', { color }));
  base.connector(name, { type: 'axis', origin: origin([x, 0, 0]), axis: [0, 0, 1] });
  arm.connector('pivot', { type: 'axis', origin: origin([0, 0, 0]), axis: [0, 0, 1] });
  rig.mate(name, `base.${name}`, `${name}.pivot`, 'revolute', { limitsDeg: [0, limit] });
}

function stop(name: string, x: number, y: number) {
  const block = rig.part(name, box(4, 4, 4).translate(-2, -2, 0).finish('steel'));
  base.connector(name, { type: 'frame', origin: origin([x, y, 0]) });
  block.connector('mount', { type: 'frame', origin: origin([0, 0, 0]) });
  rig.mate(`${name}-mount`, `base.${name}`, `${name}.mount`, 'fastened');
}

rotaryArm('input', 0, 90, '#2563eb');
rotaryArm('output', 40, 360, '#ea580c');
stop('input-stop', 0, 12);
stop('output-stop', 28, 0);
rig.coupleMates('output', { source: 'input', ratio: 4 });
return rig.model();
