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
the cavity conforms to FCC rules, Part 68 Subpart F, which is not in the library), so:
- the 8 contacts are the board terminals at the seating plane, not the mating contacts in the cavity;
- the mating face is the housing front, the whole width of the shield, not the cavity opening;
- there is no latch landmark; the keying is named latch-slot but has no position until a source for the cavity is
  imported.
The drawing gives no pinout; pinoutRequired is false.

**What varies between boards.** Integrated magnetics, LEDs in the front face, stacked USB ports above the jack, the
shield shape and panel ground tabs, and whether the latch slot faces the board or away from it.

**Modelling the job housing.** Draw the front face as the node mating-face in the plane z = envelopeDepth / 2, with
the cavity as the photo shows it; keep everything inside the envelope; draw the 8 terminals at the standard's contact
positions.
