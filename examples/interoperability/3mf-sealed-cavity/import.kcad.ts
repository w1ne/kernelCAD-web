// The 3MF has a 10 mm outward shell and a 4 mm inward shell, leaving 3 mm walls.
const part = await lib.from3MF('./sealed-cube.3mf');
// This bore crosses the 3 mm top and bottom walls and the sealed void.
const drilled = part.subtract(cylinder(30, 1).translate(5, 5, -10));
return drilled;
