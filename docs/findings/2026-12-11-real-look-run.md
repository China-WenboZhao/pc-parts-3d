# Real-look regeneration of the three boards (2026-12-11, afternoon)

The three boards from the morning run were deleted, then regenerated from their names in parallel. This run used the look core (fast-3) and the 31 library connectors ported to detailed shapes. Each board had one author agent, and one independent reviewer for each of up to 3 review rounds.

| Board | Total | Author (build + fixes) | Reviews (3 rounds) | Shipped known issues |
|---|---|---|---|---|
| ASUS M5A97 | 2 h 47 min | 41 + 13 + 14 min | 38 + 35 + 19 min | 9: 2 offsets of 1.2–1.5 mm, 7 minor looks |
| ASUS B650E MAX GAMING WIFI W | 2 h 52 min | 55 + 14 + 8 min | 43 + 20 + 25 min | 9: the AM5 contact field (library), 8 minor |
| ROG STRIX B850-A GAMING WIFI7 NEO | 3 h 40 min | 59 + 19 + 12 min | 41 + 37 + 45 min | 10, all minor, including 2 failing checks: the I/O-cover overhang and a 2.16 px registration |

## What we learned
- **Looks.** Every final reviewer judged the board real-looking beside its photos. The photo projected onto the board and part tops, the relief heatsinks and the detailed connectors all show. The remaining giveaways are small:
  - rear port openings that are not black;
  - the AM5 load plate;
  - colour shifts in the renderer.
- **Sockets and pins.**
  - All interface errors were fixed before shipping.
  - Both AM5 boards had 6 of 7 fan headers turned 180°, as in the morning run, and every manual cross-check passed on them.
  - **The cause:** both authors read the wall side from the post row's sub-millimetre offset in the housing. Parallax on the tall post tips flips that offset, and a pin1Side across the row only restates the misreading.
  - The reviewers read the reliable cue: the wall's top strip over three posts, with the fourth post clear.
- **Other errors that only the reviewer caught:**
  - wrong connector types (vertical against right-angle SATA);
  - USB 2.0 headers missing their shrouds, on two boards;
  - a 90° fault in the library's AM5 socket;
  - an I/O cover filling every rear port;
  - 1–7 mm offsets from hand parallax corrections.
- **Time.**
  - The authors' work took 68–90 min per board, close to the target.
  - The reviews took 88–123 min. Each fresh reviewer re-audits the whole board and finds new, smaller issues, so majors fell from 5 to 3 to 2 but never reached 0.
  - **The review loop is now the bottleneck.**

## Changes proposed (to check against PRINCIPLES.md before making them)
Changes 2 and 4 were made in afe9a91, in a smaller form:
- **The pin-1 rule:** a side across a single row is not compared. There is no 1 mm threshold, because two-row 2.00 mm headers sit exactly 1 mm off and their rows can be told apart under parallax. The fan headers' orientation text names the wall-strip cue.
- **The overhang:** the outline and overlap checks test a relief's body only.
- **The shield openings:** tracing one aperture per port is a docs rule, because the apertures are traced from the photo.

The review loop (change 1) stays as it is for now.
1. **The same reviewer for all rounds.** Rounds 2 and 3 check the earlier issues, plus any new interface error. This removes re-audit variance and should halve review time, and it fits principle 2's "one reviewer".
2. **pin1Side compared only along an axis where the built pin 1 is at least 1 mm from the housing centre.** Otherwise the check reports "not compared". Each keyed library standard also names its reliable orientation cue, and part_status shows it.
3. **A plug-clearance check:** each port's mating axis must be free of other parts for its plug depth.
4. **Reliefs may overhang the board outline,** so the I/O cover can reach the rear shield. The rear shield also gets one opening per port, not one per stack.
5. **Library fixes, made by one agent between batches:**
   - the AM5 contact field's orientation, and its load-plate screws and lever;
   - the audio-jack bore floor as a cavity;
   - the USB-A insert split into tongue and cavity;
   - the RJ45 LEDs, one role per lens, and a face role;
   - separate DDR5 latch and fixed-tower lengths;
   - a PCIe x16 latch;
   - the vertical SATA body width;
   - the USB 2.0 shroud made visible as a param.
6. **Tool fixes:**
   - the part_render stack overflow on AM5 sockets (review.mjs spreads every vertex into Math.min);
   - dark metals that glint bright;
   - saturated photo colours that the renderer washes out;
   - `lib:` sources refused in rearShield.sources.

## Fixes made after the run (2026-12-11)
The user approved changes 5 and 6, without the plug-clearance check (3) or the SATA width. The six checks pass on c90a467.
- **Tools (7000257):**
  - part_render no longer overflows the stack on AM5: review.mjs reduces over the vertices instead of spreading them.
  - rearShield.sources accepts `lib:` IDs.
  - SKILL.md: set look params (shroud, latch, fixed end, LEDs) as the photo shows them.
- **Library, in place** (look params with defaults; the finished boards rebuild unchanged until a job sets them):
  - audio-jack-3p5@1: the bore is drawn only by the cavity (b9fb338).
  - usb-a-receptacle@1: the cavity walls take `cavity` and the tongue keeps `insert` (23b42eb).
  - rj45-jack@2: `ledLensRight`, with `lensColours` one (the default) or two (23724bd, 8ef98b1).
  - ddr5-dimm-socket@2: `fixedTower` full or short (337641f).
  - pcie-cem-x16-slot@1: `latch` none or lever (88322c5).
  - pin-header-2p54@1: the shroud guidance and `pin2Wall` (5d1ace6).
- **Library, new version (1eca862): am5-lga1718-socket@3.**
  - The pin map is unmirrored. A1 is at (-x, -z), under the load plate's triangle, with the lever at +x.
  - It adds the Torx frame screws, the window notches, and the lever outside the frame.
  - Its origin is the footprint centre, so a job moving to @3 must move `at` and drop leverSide.
  - Every size except the package size is unknown: no AMD drawing was found.
- **Renderer (c90a467):**
  - The studio is lit from the camera, with Khronos PBR Neutral tone mapping, and metal edge reflection is limited by the base colour.
  - Results: the HS_VRM blue goes from #69b9d1 to #45afdd (the photo is #4ab2dd); the nickel audio shell from #4d413c to #84756f; the B650E gold slot's brightest 1 % from #dadada to #1f1f22.
  - Dark housings shade slightly flatter than before.
- The committed boards still cite their old library versions. A rebuild picks up the in-place changes, which alters its GLB and needs a re-review.

## The connector review of those fixes, and what followed
An independent review (.superpowers/fast/connector-review-2.md) rated the audio, USB-A, RJ45, DDR5, pin-header and fan-header changes ok.
- **AM5 @3:** the orientation is right. The photos, the ASUS manual and the pin map's own land functions agree, and the SVG's "Bottom View" label is wrong. But the frame was about 7 mm short at the hinge end.
- **PCIe latch:** fixed at the M5A97 size.
- **Renderer:** dark housings shade flatter in the close-ups.

The user set the priority: pins, counts and sockets first, then positions and sizes (correct, though not strictly), then colours (close is enough). So:
- **Dropped:** the renderer follow-up and the PCIe latch variant. The latch is look-only, and the B850 draws no latch.
- **Tools (7389502):**
  - A size override is refused only when it moves a contact by 1 µm or more, so float noise no longer refuses it.
  - The contact sheet rings pin 1 in green when it is a site with no land (AM5 A1).
- **Workflow (0ff1b03):** `at` may be the part's box on a top photo, two opposite corners at board level. This is the same reading as the centre, so it adds no step.
  - The part sits at the box's centre, and the outline check compares the built footprint with the box, each edge within 1.5 mm.
  - On a B650E copy it reported the old AM5 @3 frame as 5.6 mm short in z: the size gap a gate could not see before.
- **Library (b02d4cb):** AM5 @3's frame is now 55.5 x 74 mm, with the axle on the frame and a longer handle.
  - New overridable markInset and markGap place the triangle, because the boards differ.
  - The frame-setting sizes are marked not overridable.
  - Both board copies pass the box check: within 0.6 and 0.75 mm on library sizes, and 0.35 and 0.65 mm with their photo overrides.

The six checks pass on b02d4cb.
