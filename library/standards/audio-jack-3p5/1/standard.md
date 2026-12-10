# audio-jack-3p5@1: 3.5 mm audio jack, right angle SMT

**What it is.** A board-mounted, right-angle 3.5 mm phone jack for a three-conductor (tip, ring, sleeve) plug,
inserted from the side (insertionAxis +z, out of the bore). The bore is round, so the jack has no keying.

**Where the numbers come from.** Every dimension is read from lib:same-sky-sj-352x-smt (Same Sky SJ-352X-SMT audio
jack datasheet, 2025-04-15, page 2, mechanical drawing; tolerances X. +/-0.5, X.X +/-0.3, X.XX +/-0.20, PCB +/-0.05):
- the envelope: 9 across the terminal tabs (bottom view; the housing itself is 6 wide), 5 high above the seating
  plane, and 14.5 of housing plus the 2.5 collar deep (side view); the pegs below the board and the 2 behind the rear
  face are left out;
- the bore: 3.60 across, its centre 2.5 below the top (front view), at the front of the collar;
- the terminals (recommended PCB layout, top view): terminal 1 (sleeve) 2.4 and terminal 2 (tip) 11.8 behind the
  front face of the housing on the right, terminal 3 (ring) 4.4 behind it on the left; the side pads run from 2.3 to
  5.1 from the centreline, and each contact sits at its pad's centre.

**Frame and what is not sourced.** Origin at the envelope centre, +z out of the bore, +y up, +x to the right of a
viewer facing the bore. The datasheet does not dimension the spring contacts inside the bore, so the three contacts
are the board terminals at the seating plane, not the points where the plug touches. This is the three-terminal
model, SJ-3523-SMT; the SJ-3524-SMT adds terminal 4, a tip switch behind the housing (pad 0.75 left of the centreline,
2.6 beyond the rear face), which this standard leaves out. The datasheet names the pins (1 sleeve, 2 tip, 3 ring) but
not their direction, which depends on whether the jack is an input or an output, so there is no static pinout and
pinoutRequired is false; the job gives each jack's pinout from the manual.

**What varies between boards.** Rear-panel audio jacks are often a stacked module of several jacks in one housing,
with coloured inserts, a different collar and a different footprint; the 3.5 mm bore and the tip, ring and sleeve
order along it are what stay the same.

**Modelling the job housing.** Draw the front of the collar, with the bore, as the node mating-face in the plane
z = (bodyDepth + collarLength) / 2; keep everything inside the envelope; draw the three terminals at the standard's
contact positions.
