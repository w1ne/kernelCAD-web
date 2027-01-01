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

## CAD authoring discipline

For any task that creates or modifies CAD output, use the bundled
`kernelcad` skill first and load `kernelcad-authoring` before editing a
`.kcad.ts` model. The source file is the design source of truth; generated
PNG/MP4/STEP/STL/score artifacts are evidence or deliverables, not files to
hand-edit.

Adopt this loop:

1. Classify the job and write down the engineering intent before coding.
2. Plan the `.kcad.ts` source, parameters, imports, explicit output artifacts,
   and verification commands.
3. Edit source and provenance only.
4. Generate named targets only; do not refresh whole artifact directories unless
   the task is explicitly a release/demo rebuild.
5. Validate with deterministic commands before relying on screenshots.
6. If a rendered artifact is produced, inspect it visually and report concrete
   visible evidence. Do not mark visually broken CAD done because tests passed.
7. When visual evidence matters, run `kernelcad render inspect <file> <outDir>`
   to produce a deterministic inspection bundle with a manifest and canonical
   RGB views. Add `--channels rgb,mask,depth,normals` when machine-readable
   object masks, depth, or view-space normals are needed. Use `--focus <names>`
   or `--hide <names>` to isolate feature ids or assembly part names when
   clutter would obscure the check. Keep richer channels in the same manifest
   packet; do not replace the canonical RGB views.

Prefer `lib.fromSTEP(...)` for real purchased components such as servos,
bearings, motors, fasteners, sensors, PCBs, and connectors. Hand-modeled
placeholder boxes/cylinders are acceptable for blockouts, but final review must
either replace them with vendor/catalog geometry or label the limitation.

## Working in this tree

- Sign commits with `git commit -s`. After a stacked branch lands, retarget its
  child to `develop`. An add/add conflict says nothing about which copy is newer.
- Import lower layers only: shared → kernel → modeling → kinematic → agent → studio
  (lowest first). After reducing cycles or findings, run
  `npx tsx scripts/qualityBaselineRegen.ts` without raising either baseline.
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
