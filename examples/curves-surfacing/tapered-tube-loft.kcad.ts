// Holed loft: a tapered duct with a through bore.
//
// Each section is one sketch profile: an outer circle minus a smaller bore
// circle. Loft the profile directly — the outer loops build the wall and the
// matching hole loops build the through-cutters.
//
// RUN
//   npx tsx src/agent/cli/index.ts evaluate examples/curves-surfacing/tapered-tube-loft.kcad.ts
//
// EXPECTED (analytic, mm)
//   Outer frustum R18 → R10 over h = 40:  24 160π / 3 mm³
//   Bore  frustum R14 → R6  over h = 40:  12 640π / 3 mm³
//   Wall volume:                          3 840π      ≈ 12 063.72 mm³

const lower = await path().circle(0, 0, 18).subtract(path().circle(0, 0, 14));
const upper = await path().circle(0, 0, 10).subtract(path().circle(0, 0, 6));
return lower.loft(upper, { spacing: 40 });
