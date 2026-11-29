// Half of a symmetric support plate, bounded on the x + y = 0 plane.
// The oblique mirror should join the two exact prism halves into one solid.
const half = path()
  .moveTo(0, 0)
  .lineTo(12, -12)
  .lineTo(20, -4)
  .lineTo(20, 8)
  .lineTo(0, 8)
  .close()
  .extrude(8);

return half.mirror({ origin: [0, 0, 0], normal: [1, 1, 0] } as never);
