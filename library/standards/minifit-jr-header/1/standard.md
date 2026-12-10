# minifit-jr-header@1: Mini-Fit Jr. vertical header, 8 or 24 circuits

**What it is.** The Molex Mini-Fit Jr. vertical through-hole header (44206 series, mates with the 5557 receptacle):
two rows of contacts at 4.20 mm in a tall housing with polarized cavities and a latch on one long face. On a
motherboard it is the 24-pin ATX main power connector and the 8-pin +12V CPU connector. The pinout is per instance
(pinoutRequired), from the board's manual; the standard has no static pinout.

**Params.** `rows` 2; `cols` 4 (8 circuits) or 12 (24 circuits), the sizes the circuit-size table covers that the
board uses. The table starts at 8 circuits, so a 4-circuit (2 x 2) header is not this standard.

**Where the numbers come from.** All are T2, from lib:molex-sda-44206-001 (SDA-44206-001 rev C3, sheet 1 of 1, third
angle projection; general tolerances two places +/-0.13, one place +/-0.25): the 4.20 pitch between rows and
circuits, the 2.5 from the latch-side face to the latch-side row and the 11.90 latch (top view), the 9.6 depth
(profile beside the top view), the 12.8 height (end view), and the 5.4 by which the housing length B exceeds the
outer circuit span A in every row of the circuit-size table.

**Frame.** Origin at the housing centre on the board's top surface, +y up (the insertion axis), +x along the length,
+z towards the latch. Positions 1..cols are the row away from the latch, along +x from pin 1 at -x; positions
cols+1..2 cols are the latch-side row in the same direction, so 13 is beside 1 (row_major). The drawing's rib marks
circuit 1 at the bottom right of its top view, with the latch at the top: the frame seen from the top and turned a
half turn shows exactly that. The ASUS manual's ATX_PWR and CPU_12V_1 figures agree (latch on the +12V / 13-24
column, pin 1 at the bottom of the other column), and so do this board's part.json pinouts. ATX 2.2 Figure 8 draws
the same pinout mirrored, as seen from the other side, so it is not used for the orientation.

**Keying and landmarks.** The 24-circuit keying is the cavity pattern of the top view, position by position:
1-12 S C C S S C C S S C C S, 13-24 C S S C C S S C C S S C (S square, C with the two corners on the side away
from the latch chamfered); the ASUS manual's ATX_PWR figure draws the same pattern. The drawing shows no 8-circuit
cavity pattern, so the 8-circuit keying is "unknown". The `latch` landmark, view top, is the latch centred on the
length at the mating end of the latch-side face, [0, housingHeight, housingDepth / 2].

**What is not sourced.** The height of the contacts inside the cavities (contacts are put at half the housing
height, a stated convention), the contact size (so there is no buildCore), the latch's protrusion beyond the face
and its height, the end lugs that hold the optional mounting pegs (dim C of the table gives only the peg spacing),
and the 8-circuit cavity pattern. The envelope is the housing body.

**What varies between boards.** The housing colour, the maker, whether it has mounting pegs, and the cavity pattern
of a size the drawing does not show.

**Modelling the job housing.** Draw the housing body as the node `mating-face`, its top the mating face, with the
cavities as dark recesses at the contact positions if the photo shows them. Draw the latch as the node `latch`: a
plate latchWidth wide on the latch-side face, flush with it (the protrusion is not dimensioned, and the envelope
ends at the face), at the mating end, centred on the landmark. Draw the contacts as contact-tagged meshes at the
contact positions, inside the envelope.
