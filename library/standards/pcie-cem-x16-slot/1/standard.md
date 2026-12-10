# pcie-cem-x16-slot@1: PCI Express x16 edge-card connector

**What it is.** The board-mounted PCI Express x16 card slot: a vertical, through-hole edge-card receptacle with 164
spring contacts at 1.00 mm, 82 on each side of a 1.80 mm slot, and a key across the slot after the 11th contact of
each side. The card is pushed straight down into the slot (insertion axis +y). The numbers come from Molex sales
drawing SD-87715-901 revision G (lib:molex-sd-87715-901), the X16 row of its sheet 1 table (164 positions, N = 70,
DIM A 71.65, DIM B 89.00). The drawing shows no retention latch, so the standard has no latch landmark.

**Where the numbers come from.** All from sheet 1:
- Top view: the 1.00 TYP pitch, 10 SPACES AT 1.00 REF before the key, "N" = 70 spaces after it, the 14.50 REF from
  the housing end at the PIN #A1 IDENTIFIER to the key centreline, 1.50 REF from the key centreline to the first
  contact after it, the 1.80 slot width and DIM B 89.00 +/-0.23.
- Front view: 11.25 MAX housing height, the 1.73 +/-0.08 key, 11.65 REF and DIM A 71.65 REF from the key to the
  slot ends, and the solder tails either side of PEG 1, 1.35 REF and 1.65 REF.
- Side view: 3.75 MAX from the slot centreline to the plain face and 5.10 +/-0.15 to the stepped tabs.
- SECTION A-A: the slot bottom 3.40 +/-0.15 above the seating plane, the slot 7.80 deep, the contact points 4.4
  +/-0.20 above the slot bottom and 0.90 +/-0.20 apart.

The general tolerance is +/-0.25 (2 places) for REF and untoleranced values. The contact counts come from the spans
(10 / 1.00 + 1 = 11 and 70 / 1.00 + 1 = 71), so the standard has no params.

**Derived, not dimensioned directly.** The drawing gives no dimension from the last contact before the key to the
key. The standard takes the contact spacing across the key as 1.35 REF + 1.65 REF = 3.00, the spacing of the solder
tails either side of PEG 1 in the front view, whose tails drop straight below their contacts. It puts contact 1 at
3.00 from each housing end, which agrees with both table rows: 3 + 10 + 3 + 6 + 3 = 25.00 for X1 and
3 + 10 + 3 + 70 + 3 = 89.00 for X16. The contact positions are the unmated contact points, 0.90 apart at the slot
centre. With a card inserted they spread to the card's faces; the drawing does not give the mated position.

**Numbering and sides.** Positions 1-82 are A1-A82, the row on the PIN #A1 IDENTIFIER side (-z). Positions 83-164
are B1-B82, the row on the side of the stepped tabs (+z), the 5.10 face. Each row counts from the identifier end:
A1/B1 to A11/B11 before the key, then A12/B12 to A82/B82. The drawing marks only A1. The B row is the opposite side,
as the CEM side names A and B say.

**Frame.** Origin on the board's top surface at the centre of the envelope. +x runs along the slot from the
identifier end, +y points up and +z points towards the tab side. The envelope is 89.00 long, 11.25 tall and 8.85
deep, from the plain face to the tab faces (3.75 + 5.10). The slot centreline therefore sits at
z = (3.75 - 5.10) / 2 = -0.675. The mating face is the slot opening in the housing top, 11.20 above the board
(3.40 + 7.80). It runs from the slot end on the identifier side to the far end, 11.65 + 1.73 + 71.65 = 85.03.

**Landmarks and keying.** One landmark, `key`, seen from the top. It is the bridge across the slot at
x = 14.50 - 89.00 / 2 = -30.00, centred at mid-depth of the slot (y = 3.40 + 7.80 / 2), within half the pitch. The
keying is `pcie-cem-key`.

**What varies between boards.** The housing colour, any metal reinforcement shroud, a board-side retention latch (a
board's slot may have one at the far end even though this drawing has none), and the slot's position and
orientation on the board. A latch, when a board has one, is board appearance from the photos, not this interface.

**Modelling the job housing.**
- Draw the housing as a box 89.00 x 11.25 between the plain face at z = -4.425 and the tab faces at z = +4.425.
- Open the slot opening as the node `mating-face`, its top at y = 11.20 over the 85.03 x 1.80 opening.
- Draw the key bridge as the node `key`: keyWidth wide, spanning the slot from its bottom to its top.
- Draw the 164 contacts as small meshes tagged `{featureType: 'contact', contactPosition}` at the positions
  `contacts()` gives. The drawing gives no contact width, so take a small box well inside the pitch.
