# kernelCAD-web · develop

This tree ships reusable geometry, tools and the generic renderer. Keep hosted UI,
billing, entitlements, supplier integrations, commissions and manufacturing policy
private, including fixtures, tests, strategy and competitor comparisons. Check npm
contents as well as source. Keep mixed modules private until separated and reviewed.
Do not add product exports or hosted deployment workflows here.

## Working in this tree

- Sign commits with `git commit -s`. After a stacked branch lands, retarget its
  child to `develop`. An add/add conflict says nothing about which copy is newer.
- Import lower layers only: shared → kernel → modeling → kinematic → agent → studio
  (lowest first). After reducing cycles or findings, run
  `npx tsx scripts/qualityBaselineRegen.ts` without raising either baseline.
- For legacy `.kcad.ts` edits see `kernelcad-authoring`. Use `lib.fromSTEP(...)`
  for vendor geometry. Regenerate named outputs from source rather than editing exports.
  `kernelcad render inspect <file> <outDir>` accepts `--focus <names>`, `--hide <names>`
  and `--channels rgb,mask,depth,normals`.
- Reuse the existing browser profile via CDP. Give helpers an idle timeout and
  a fixed lifetime; stop only helpers you started, never the user's browser.

## Publishing

A `v*` tag is a full package release, not a site deploy. Hosted releases run
privately. Blog drafts need editorial approval before publication.
