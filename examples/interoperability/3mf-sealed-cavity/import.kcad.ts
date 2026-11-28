const part = await lib.from3MF('./sealed-cube.3mf');
const drilled = part.subtract(cylinder(30, 1).translate(5, 5, -10));
return drilled;
