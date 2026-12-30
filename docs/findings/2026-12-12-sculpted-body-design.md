# Sculpted bodies: one workflow for every PC part (branch sculpted-body, 2026-12-12)

## Why
- The user viewed the GPU pilot. The shroud is a slab with a photo on it, and the capacitors, chokes and chips on every board are texture only.
- They also plan fans, batteries, CPUs and other parts, which have no PCB.
- img2threejs (github.com/img2threejs/img2threejs) builds every visible detail in 3D from photos, but measures nothing and knows no pins.
- So the branch keeps what this workflow gets right (exact interfaces) and borrows img2threejs's 3D detail for the look.

## The idea: a part is a body plus interfaces
- **Interfaces** stay as they are. They are library connectors with exact pins, placed through registered photos and checked in code: contacts, manual, mating, frames, the box check and kind rules. Connector geometry always comes from the library, so it is never sculpted.
- **The body** is everything the part looks like. It has three kinds of piece:
  1. **The base.**
     - A PCB, for a board or a card: `body.outlineMm`.
     - For a fan, a battery or a CPU, no PCB. The part's maker-given box (`body.envelopeMm`) bounds it, and its sculpted pieces make it.
  2. **Sculpted reliefs.** A relief job model may have a model.mjs that draws its body from the photos: fan blades, a shroud's openings, a battery's wrap. It is linted like any model.mjs (pure, every number a look value with a source or labelled unknown). Conformance holds it inside the prism of its outline, traced on a registered photo, from base to top.
  3. **Look parts** (`looks` in part.json). These are the capacitors, chokes, chips, coin cells, LEDs, small heatsinks and fans seen on the photos.
     - One list. Each entry is a generic shape (`can`, `choke`, `package`, `block`, `cylinder`, `heatsink`, `fan`), a box read on a registered top photo, and a height.
     - Each is drawn in 3D inside its box. The top photo goes on its top, and its sides take the colour sampled from the photo.
     - Only parts large enough to change the look are listed: anything taller than about 3 mm or longer than about 8 mm. Small SMD parts stay texture.

## Gates
All in code; the one reviewer is unchanged.

| Gate | Interfaces | Sculpted reliefs | Look parts |
|---|---|---|---|
| Pins, counts, pin 1, facing | yes | - | - |
| Placed through a registered photo; label from the registration | yes | yes (traced outline) | yes (box) |
| Footprint measured against the photo | the box check | inside its traced prism | sized from its box |
| Inside the board outline, or the maker's envelope | yes | the envelope | yes |
| No undeclared overlap | yes | yes | yes, against interfaces and other looks |
| **Plug clearance**: nothing blocks a connector's mating direction | checked | blocks | blocks |
| Pure, linted code | job model.mjs | model.mjs | generator shapes |
| On every comparison sheet, outlined in the structural pass | yes | yes | yes |

Plug clearance is the one new gate. It is a ray from each corner and the centre of a connector's mating face, out along its insertion axis, 10 mm. Every other built part blocks it: an interface, a relief, a look part or a board feature. Declared overlaps do not exempt a blocker; that is the case round 1 of the GPU review caught by eye (the shroud over the 16-pin). The PCB itself never blocks.

## Against the principles
1. **Fast and simple.**
   - Look parts are one batched list of boxes, read in the same crop pass as the connectors, with no code per part.
   - Sculpting is only for unique large bodies (a shroud, a fan).
   - The same flow serves every kind, so a new kind needs no new tools: no PCB, no kind-specific rule to start.
2. **Checks in code, one reviewer.** Every new gate is code. The reviewer reads the same sheets, which now show 3D parts.
3. **Source it or label it.** Look shapes and sculpted bodies are estimated, look-only, and never evidence of fit. A height no source gives is unknown.
4. **Fixed during a job.** The changes stay on the branch until merged between jobs.
5. **Safe in parallel.** Unchanged. Look shapes live in generator code, not in the library, which keeps holding only connector interfaces.
6. **Looks real.** This is the purpose.

## Pilots on the branch
- The GPU (a copy): a sculpted shroud with 3D fans, the fin openings and the end slots, and a sculpted backplate.
- A motherboard copy (B650E): its large capacitors, chokes and chips as look parts.
- A fan job: no PCB, a sculpted frame, hub and blades, and its 4-pin cable connector.

Compare each with main's build in the viewer, then decide whether to merge.
