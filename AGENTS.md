# kernelCAD-web · develop

This tree ships reusable geometry, tools and the generic renderer. Keep hosted UI,
billing, entitlements, supplier integrations, commissions and manufacturing policy
private, including fixtures, tests, strategy and competitor comparisons. Check npm
contents as well as source. Keep mixed modules private until separated and reviewed.
Do not add product exports or hosted deployment workflows here.

## Engineering evidence

- For material features, compare current official workflows privately, avoid
  duplicate tools, update the relevant guide, and verify the live surface after
  deployment. Produce a short actual-workflow MP4, retain its source, invocation
  and evidence, inspect the result and link the bundle in the PR.
- Keep source immutable for each evidence revision. Regenerate artifacts from
  source; inspect rendered output and run deterministic checks. Label any
  placeholder for vendor geometry. Distinguish replay, simulation, local checks,
  deployed behavior and physical acceptance.
- Track unfinished work in issues, decisions in PRs/code/tests. Do not create
  parallel implementation plans or archived plan copies.
- Keep PASS, FAIL, WARN, NOT_RUN, UNSUPPORTED and ASSUMPTION distinct; missing
  evidence is not a pass.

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
privately. Read the applicable deployment runbook and current workflows; verify
the actual deployment and live URL, including cache purge separately. Blog
drafts need editorial approval before publication.

For v0.X.0 release PRs, require the named demo's whats-new sections (Hero
artifact, Why memorable with three bullets, What's new) and meta.json keys
heroArtifact, catalogSource, overrideApprovedBy. The hero must show a real job
with passing verification or fabrication evidence, not a bare primitive.
Report non-null overrideApprovedBy for traceability.
