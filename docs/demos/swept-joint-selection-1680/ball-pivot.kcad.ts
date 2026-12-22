// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

const arm = assembly('ball-pivot');
const socket = arm.part('socket', cylinder(8, 10).subtract(sphere(4.2).translate(0, 0, 8)));
const stud = arm.part('stud', sphere(4).union(cylinder(10, 2).translate(0, 0, 2)).translate(0, 0, 8));
arm.ball('pivot', socket, stud, { origin: [0, 0, 8] });
return arm.model();
