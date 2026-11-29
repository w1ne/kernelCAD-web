// Half of a symmetric support plate, bounded on the x + y = 1 plane.
// Mirror the exact B-rep across that oblique plane to make the full part.
const half = path()
  .moveTo(1, 0)
  .lineTo(13, -12)
  .lineTo(21, -4)
  .lineTo(21, 8)
  .lineTo(1, 8)
  .close()
  .extrude(8);

return half.mirror({ origin: [1, 0, 0], normal: [2, 2, 0] });
