# PC-part reconstruction workflow
Given a part's full name, the host agent drives the [skill](skills/pc-part-reconstruction/SKILL.md)'s tools: part_status names the job's phase (init, sources, spec, build, review, done) and what to do next. The author is the controlling agent. The reviewer, a separate subagent briefed by [agents/reviewer.md](skills/pc-part-reconstruction/agents/reviewer.md), reviews the built model in up to two rounds per new release. The first round covers the whole export. When it requests fixes, the second round verifies them and records any remaining issues.

Where to read on:
- [SKILL.md](skills/pc-part-reconstruction/SKILL.md): the tools, the loop, the labels and the hard rules; [PRINCIPLES.md](skills/pc-part-reconstruction/PRINCIPLES.md): the workflow principles.
- [format.md](skills/pc-part-reconstruction/references/format.md): the job's and the library's files and the checks; [connectors.md](skills/pc-part-reconstruction/references/connectors.md): connectors and job models; [contract.md](skills/pc-part-reconstruction/references/contract.md): what the contract claims, mating and assembly.
- [AGENTS.md](AGENTS.md): setup, the six checks, the hook and the push rules.

The agents do the research, the modelling and the judging. The scripts check the sources' bytes, each model against its connector, the contacts against the manual, the facing, footprints and overlaps, the registrations' held-out residuals and the file format. They do not authenticate reviewers or simulate collisions.

## Clone the workflow

Run `npm ci` from the checkout. Shared connector drawings are cited in `library/sources/index.json`. To restore a missing drawing, call `source_add` with `library: true` and the receipt’s ID, title, locator, kind and URL, or supply an exact local copy with `file`. The tool restores the file only when its bytes match the recorded hash. Run `library_sources` to see which references are available.

## What a result means
Every interface carries a position label and a shape label: measured, drawn, estimated or unknown. Missing evidence lowers them and is listed in output/report.json; failing checks and the reviewer's remaining issues ship as known issues, never blocking. Keep four questions separate:
- Is the file valid?
- Is the modelled interface accurate?
- Is its source evidence sufficient?
- Does it fit a particular counterpart?

Some examples:
- A documented four-pin male CHA_FAN header is a source fact.
- A model with four identified contacts still needs its housing, pin 1 and keying reviewed.
- A generic connector drawing stays nominal until the installed supplier part is identified.
- Equal pin counts do not make EPS CPU power and PCIe GPU power interchangeable.

## Reuse and later assembly
Use a separate job for each exact part and revision. Reuse a connector's interface as a library connector, identified by its supplier part or drawing revision, and draw each board's housing as a job model that implements it; a type the library lacks is a job connector until library_promote adds it between batches. A part that differs only in a param of the connector, such as a 2 x 7 header beside a 2 x 5 one, reuses the model with params on its instance. A cable has two independently described ends. Knowledge facts keep their sources and conditions, such as the DDR generation, support limits and lane sharing. Pair assessment treats the mechanical, electrical, firmware and clearance questions independently; assembly also needs verified mating transforms, retention actions and swept clearance ([contract.md](skills/pc-part-reconstruction/references/contract.md)).

## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`. Add `&interface=<id>` to open on one interface. The server:
- listens on 127.0.0.1 only;
- answers GET and HEAD only;
- serves repository files read-only;
- serves from node_modules/ only node_modules/three/, for the page's import map.

For an existing private static viewer, stage the reviewed bundle before creating its gallery link. Run `node viewer/stage-models.mjs <site-directory> jobs/<kind>/<slug>`. You can pass several jobs or rerun the command to restore missing files.

The synthetic fixtures of the checks test software decisions; they do not certify real hardware.

## Stage the GitHub Pages demo

The public gallery repository keeps its chosen job IDs in `selection.json`. Add a job there when you want to share it, or replace a selection to keep the gallery small. Local jobs stay available in the local viewer independently.

From the workflow checkout, stage a new site using the gallery’s list. Supply a local catalog when publishing its verified exports.

```sh
node viewer/stage-demo.mjs <new-site-directory> \
  --selection <gallery-checkout>/selection.json \
  --catalog <local-catalog-directory> \
  --site-url https://china-wenbozhao.github.io/pc-parts-3d-gallery/
```

Omit `--catalog` to read the selected reviewed jobs directly from the checkout. Without `--selection`, the command uses the starter list in `viewer/demo-parts.json`. A source catalog supplies model files for selected IDs. The gallery catalog, README, category cards, family links, thumbnails and accessories all follow the selection. The site URL points each README preview to its hosted model.

Local builds use their registered textures even when you omit `license` at import. The public exporter keeps each embedded image whose bytes match a source recorded as `redistributable`. This applies to the main model, its preview and each downloadable accessory. For older exports that lack a source hash, staging can read the matching receipt from the local job. Other surfaces use their authored finish or a color sampled from the registered face, so photo-only lettering on those surfaces can appear plain. The site serves gzip-compressed models. **Download GLB** saves a standalone file for Blender with its public textures embedded.

Replace the gallery’s generated files with the staged site, including `.nojekyll` and the bundled Three.js runtime. Remove generated files for any choices you retired. Commit and push to the gallery’s `main` branch to deploy GitHub Pages.
