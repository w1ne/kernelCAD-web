const [outline, hole] = await lib.fromDXF('./round-plate.dxf');
return outline.extrude(2).subtract(hole.extrude(2));
