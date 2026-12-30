# PC Parts 3D

**Reconstruct PC hardware from product photos, manuals, and drawings.**

Give a coding agent the exact product name. The workflow builds the part in Three.js and exports a real-scale GLB with named interfaces and source-backed data for inspection and assembly planning.

**[Open the live 3D gallery](https://china-wenbozhao.github.io/pc-parts-3d-gallery/)** · [Quick start](#quick-start) · [Hardware validation](#hardware-validation)

The gallery currently includes 143 products across nine categories and 409 separate accessories. Open a part to inspect its interfaces or download a standalone GLB for Blender. GitHub Pages publishes updates from the gallery repository’s `main` branch. [Gallery repository](https://github.com/China-WenboZhao/pc-parts-3d-gallery)

PC Parts 3D uses JavaScript adaptations of img2threejs material presets, photo analysis, texture projection, and render comparisons. The third-party notices list the upstream revision and the methods adapted from it. [img2threejs](https://github.com/img2threejs/img2threejs) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Features

- **PC-specific generators.** Build cases, coolers, CPUs, fans, GPUs, memory, motherboards, power supplies, and storage. Each generator handles the geometry and interfaces relevant to that category, such as case mounts, fan blades, or CPU package outlines.
- **Addressable interfaces.** Select a port, header, slot, or mount in the viewer. The model and asset data identify its geometry, mating direction, keying, and contacts where the evidence supports them.
- **Assembly data.** Use recorded dimensions, case mounts, and clearances to plan placement. The `mating_assess` tool evaluates a pair of interfaces across mechanical, electrical, firmware, and clearance checks and reports where evidence is missing.
- **Parts as shipped.** Fitted hardware and captive leads stay on the main model. Loose items such as modular cables, brackets, and mounting kits can be opened as separate GLBs.
- **Interactive viewer and catalog.** Rotate the model, switch inspection views, and highlight interfaces and their contacts. The catalog can group related variants while each SKU keeps its own model and interface data.
- **Resumable local jobs.** Each SKU and revision has its own job folder, with saved sources, specifications, and review history. `part_status` reports the current phase and the next action.

## Workflow

```mermaid
flowchart LR
    Sources["Collect sources for the exact part"] --> Spec["Register photos and author the model"]
    Spec --> Build["Build the GLB and run checks"]
    Build --> Review["Render and review"]
    Review -->|One revision if needed| Spec
    Review --> Release["Release the model with its report"]
```

## Hardware validation

`part_build` checks the exported geometry against the specifications and source evidence. Which checks can run depends on what the available sources establish.

| Check | What it verifies |
| --- | --- |
| Sources and registration | Source file hashes and registration error measured against held-out photo points |
| Interface inventory | Documented counts and types of interfaces, contact counts, and pin 1 when the manual identifies it |
| Connector geometry | Contact positions, spacing, keyed gaps, gender tags, and mating frames against versioned connector definitions |
| Physical layout | Product dimensions, component footprints and overlaps, insertion direction, and clearance around plugs and rear shields |
| Category rules and export | Hardware-specific layout rules and Khronos glTF validation for the main and accessory models |

A reviewer separate from the author checks shape and finish against registered photos and inspects close-ups and contact sheets. A source-confirmed missing, extra, or misplaced interface or fitted component is a major finding. Each release gets a full review and, when needed, one round to verify fixes. The report retains remaining issues and labels each interface's position and shape as `measured`, `drawn`, `estimated`, or `unknown`.

## Quick start

Use Node.js 20.6 or later. The source index records the URLs and checksums of shared reference drawings. Run commands from the repository root.

```sh
git clone https://github.com/China-WenboZhao/pc-parts-3d.git
cd pc-parts-3d
npm ci
```

Ask your coding agent to run the reconstruction.

> Use `skills/pc-part-reconstruction/SKILL.md` to reconstruct the ASUS B650E MAX GAMING WIFI W. Collect sources for this exact model, build and render it, and follow the review workflow.

After the job is created, check its progress or pick up where it left off.

```sh
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_status \
  --job jobs/motherboard/asus-b650e-max-gaming-wifi-w
```

Once the model is built, start the local viewer.

```sh
node viewer/serve.mjs 5181
```

With the ASUS job above in your checkout, open this address on your computer.

```text
http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w
```

Add `&interface=<id>` to open a specific interface. The hosted example is available to everyone. [Open the ASUS B650E MAX GAMING WIFI W](https://china-wenbozhao.github.io/pc-parts-3d-gallery/viewer/index.html?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w)

## Job outputs

| File | Contents |
| --- | --- |
| `output/model.glb` | Main 3D model at real-world scale |
| `output/accessories/*.glb` | Separate models for included accessories, when present |
| `output/asset.json` | Product identity, dimensions, interface data, and source references |
| `output/report.json` | Check results, evidence labels, and remaining issues |
| `work/renders/` | Whole-part views, photo comparisons, and interface close-ups |

Each path is relative to `jobs/<kind>/<slug>/`. The workflow repository ignores `jobs/`. See the release instructions for keeping job history locally. [Local job releases and development checks](AGENTS.md)

## Documentation

- Agent instructions and tool calls for authoring a part. [Reconstruction skill](skills/pc-part-reconstruction/SKILL.md)
- Job layout, viewer setup, and demo staging. [Workflow guide](PC_ASSET_WORKFLOW.md)
- Connector fields, compatibility evidence, and assembly requirements. [Asset contract](skills/pc-part-reconstruction/references/contract.md)
