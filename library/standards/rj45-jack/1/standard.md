# rj45-jack@1: RJ45 modular jack, single port, 8 positions, shielded

**What it is.** A board-mounted, right-angle, shielded RJ45 (8 position modular) jack, inserted from the side
(insertionAxis +z, out of the cavity). The plug's latch engages a slot in the cavity; that latch slot is the keying.

**Where the numbers come from.** Every dimension is read from lib:te-5406298 (TE C-5406298, modular jack assembly,
single port, 8 position, shielded, reverse panel ground tabs, category 4, sheet 1; general tolerance 2 places
+/-0.25):
- the envelope: 17.78 across the front shield (front view), 14.48 high above the seating plane to the top of the
  shield and 21.34 deep (side view); the housing front is 13.72 high; pegs and tails below the board are left out;
- the terminals (suggested PC board layout, component side): 8 holes in two rows 2.54 apart, 2.54 pitch in a row and
  1.27 stagger between the rows; position 1 at the left end of the row nearer the pegs; the far row's last terminal
  (position 8) 10.16 from the left peg; the two pegs 11.43 apart; the near row 6.35 behind the pegs, which are 10.92
  behind the front face (side view).

**Frame and what is not sourced.** Origin at the envelope centre, +z out of the cavity, +y up, +x to the right of a
viewer facing the cavity. The drawing does not dimension the cavity, the mating contacts or the latch slot (note 2:
the cavity conforms to FCC rules, Part 68 Subpart F), so:
- the 8 contacts are the board terminals at the seating plane, not the mating contacts in the cavity;
- the mating face is the housing front, the whole width of the shield, not the cavity opening;
- there is no latch landmark: its position is unknown (below).
The drawing gives no pinout; pinoutRequired is false.

**Latch slot: unknown position.** Part 68 Subpart F is in the library as lib:cfr-47-68-500-2000 (47 CFR 68.500,
10-1-00 edition, the most recent govinfo.gov holds; the current eCFR has no section 68.500). Figure 68.500(d)(2)(i), the 8-position jack's mechanical
specification, dimensions the latch slot inside the cavity: 4.0640 +/-0.1270 and 6.2992 +/-0.0762 wide, both centred
on the opening width W (11.9126 REF) within 0.1270 (note 8), on the side of the opening away from the contacts, with a
1.3970 minimum catch behind the front surface (note 1). It places the slot only relative to the cavity. TE C-5406298
draws the cavity in its front view, slot toward the seating plane, but dimensions neither its height above the
seating plane nor its sideways offset in the shield, and no other source in the library does. So the latch has no
position in this frame, and the standard gives no latch landmark rather than guess one. It can be placed once a
source, or a measurement of the job's jack, locates the cavity in the housing.

**What varies between boards.** Integrated magnetics, LEDs in the front face, stacked USB ports below or above the
jack, the shield shape and panel ground tabs, and whether the latch slot faces the board or away from it.

**Modelling the job housing.** Draw the front face as the node mating-face in the plane z = envelopeDepth / 2, with
the cavity as the photo shows it; keep everything inside the envelope; draw the 8 terminals at the standard's contact
positions.
