---
id: mirror-half-part
title: Build an oblique half-profile then mirror to complete it
tags: [mirror, symmetry, boolean]
keywords:
  - symmetric part
  - build half then mirror
  - reflect across a plane
when_to_use: The part is symmetric across a plane that is not parallel to XY, XZ or YZ; build one half-profile and use a point on the plane plus its normal to produce the complete solid.
---

```typescript
const half = path()
  .moveTo(1, 0)
  .lineTo(13, -12)
  .lineTo(21, -4)
  .lineTo(21, 8)
  .lineTo(1, 8)
  .close()
  .extrude(8);

return half.mirror({ origin: [1, 0, 0], normal: [2, 2, 0] });
```
