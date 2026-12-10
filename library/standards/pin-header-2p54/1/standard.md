# pin-header-2p54@1: 2.54 mm vertical pin header, open or shrouded

**What it is.** A through-hole board header of square posts on a 2.54 mm grid, inserted from the top: one row or two
rows in an open plastic strip (TE C-146280, single row; TE C-146256, double row), or two rows inside a shroud with a
centre polarization slot (TE C-5103308, AMP-LATCH low-profile header). On a motherboard it carries the USB 2.0, COM,
front-panel, audio, TPM, Thunderbolt, ARGB, S/PDIF, chassis-intrusion and clear-CMOS headers. A position may be left
empty, which with the plug's blocked cavity keys the header. The pinout is per instance (pinoutRequired), from the
board's manual; the standard has no static pinout.

**Params.** `rows` 1 or 2; `cols` 2 to 7; `missing`, the empty position (0 for none); `housing`, `open` or
`shrouded` (shrouded is drawn for two rows only). The combos are the nine this board uses.

**Where the numbers come from.** All are T2, from the three TE customer drawings in the library:

- lib:te-146256 (C-146256 rev J, double row): the 2.54 basic spacing and the dia 0.38 true position of the post tips
  (front and side views), the 4.88 housing width (top view), the 2.13 by which the housing length exceeds the
  outer post span (dim C minus dim B, the same in every row of the position table), the 2.29 housing height, the
  5.84 post above the housing and the 0.62 post (side and front views).
- lib:te-146280 (C-146280 rev J, single row): the 2.34 housing width and its own C minus B of 2.13 (position table).
- lib:te-5103308 (C-5103308 rev E2, shrouded): C minus B of 10.16 (position table), the 9.14 width (top view), the
  9.85 height to the rim (front view), the 6.10 post above the cavity floor (end view), the 0.64 post, and the
  4.19 centre polarization slot (note 2, top view).

**Frame.** Origin at the housing centre on the board's top surface, +y up (the insertion axis), +x along the
length, +z across it. Pin 1 is at the -x end; the columns advance along +x. With two rows the odd positions are at
+z and the even ones at -z, numbered column by column, so that seen from the top with the pin 1 row at the top of
the view pin 1 is at the top right, as TE C-5103308 draws it (PIN 1 top right, PIN 2 below it) and as the ASUS
manual draws its two-row headers. The single-grid layout would number the mirror image of that, so a two-row combo
returns one segment (column_major inside it) whose rows step towards -z. One row is a plain row along +x.
Contacts sit at the middle of the exposed post: for an open header postAboveHousing / 2 above the housing top.

**Keying and landmarks.** An empty position is a missing_contact landmark at its grid cell and is stated in the
keying ("position 9 empty"). A shrouded header adds the `key` landmark, view top: the middle of the centre
polarization slot at the rim of the long wall on the pin 1 row side, [0, shroudHeight, shroudDepth / 2]. A header
with no empty position and no shroud ({1, 2, 0, open}) is unkeyed: keying none, no landmarks.

**What is not sourced.** For the shrouded header the drawing gives neither the height of the cavity floor nor the
gap between the post tips and the rim (it draws the tips just below the rim), so the tips are put at the rim, a
stated convention: contact y = shroudHeight - shroudPostLength / 2. The long-wall thickness and the slot's depth
are not dimensioned. The crush ribs (.015 [.38] / .010 [.25], note 7) are left out of the envelope. TE C-5103308
also has "double bar polarization slots" (note 1), 4.70 wide and 4.70 in from each end wall in the wall on the
PIN 2 row side, and for the 10-position assembly one of them is omitted (note 3, the one at the end away from
pin 1); they are not landmarks of this version, since a board's shrouded header may come from another maker. For the
open headers the 0.64 recesses under the housing are left out (they do not change the envelope).

**What varies between boards.** The housing colour, the plating colour of the posts, which positions are empty,
and the maker of the part; a board's shrouded header may not be a TE part.

**Modelling the job housing.** Draw the housing as the node `mating-face`, a box of housingLength x housingDepth
whose top is the mating face: openHousingHeight for an open header, shroudHeight for a shrouded one (hollow it to
show the cavity if the photo shows it). Draw each post as a contact-tagged mesh centred on its contact position
(buildCore gives them). For a shrouded header draw the slot as the node `key`: a dark block keySlotWidth wide at
the top of the pin 1 row wall, centred on the key landmark. Keep everything inside the envelope.
