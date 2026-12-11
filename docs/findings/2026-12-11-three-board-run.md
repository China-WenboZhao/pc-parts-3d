# Three-board run on the fast workflow (2026-12-11)

Three motherboards were run in parallel, from the name to a reviewed, committed model, on the fast workflow (skills/pc-part-reconstruction/PRINCIPLES.md). Each had one author agent and one independent reviewer agent, with at most 3 review rounds.

| Board | Total | Build and render | Review rounds | Shipped known issues |
|---|---|---|---|---|
| ASUS B650E MAX GAMING WIFI W | 1 h 11 min | 42 min | 2 | 9 outline (library sizes), 2 minor |
| ASUS M5A97 (2011, AM3+, DDR3; from part_init) | 1 h 19 min | 44 min | 2 | 4 minor, plus the library contact gap and the ATX rule |
| ROG STRIX B850-A GAMING WIFI7 NEO | 1 h 22 min | 40 min | 3 | 8 minor |

## What we learned
- **Library.**
  - Shared connector interfaces carry over: most instances on every board used library connectors.
  - Every new job connector was either board-specific (heatsinks, buttons, LEDs, latches) or a legacy type.
  - The same connector type keeps its interface across boards, but its size and look vary: the 2x5 shroud is 20 mm in the library and 14–16 mm on the boards, and the rear ports sit in stacks. So a job needs size overrides.
- **Sockets and pins.**
  - All three boards were right after review, but not before. Two boards had a whole class of connectors turned 180°: 6 fan headers on B650E and 6 SATA ports on M5A97.
  - No automatic check caught these. The author derived the manual pin-1 side from their own rotation, and connectors with no built contacts have no pin 1 to check.
  - Pin counts and connector types were right: 86 manual cross-checks passed.
  - The reviewer was the real gate for orientation, misread positions (3–9.5 mm on M5A97) and missing parts.
- **Legacy board.** DDR3, the AM3+ PGA socket, PCI, PCIe x1 and PS/2 got their own connectors; none was reused from the modern library by mistake. The knowledge facts (memory, PCIe generation, SATA, USB providers) were checked against the manual's pages.
- **Time.** About 1 h 10–1 h 20 per board, against the 2 h limit and the 1 h ideal. A loose reviewer issue costs a round: "5-position" meant a 2×5 header.

## Changes made after the run (fast-2)
1. Default housings build their contacts, which removes about 1,000 false contact failures per board.
2. photo_register never refuses; it labels by residual. The board colour can be set.
3. Orientation: the pin-1 side cites its visual cue and is read before the rotation. The contact sheets overlay the outline, pin 1 and the key on the photo.
4. Slot-pitch check, every overlap reported at once, and `stack` ids.
5. A job can override a library size, labelled estimated.
6. Board form factors (ATX, micro-ATX, Mini-ITX, E-ATX, unknown) replace the ATX-only rule.
7. Reviewer issues give exact rows × columns or coordinates.
8. Small doc and tool fixes.
