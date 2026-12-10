# fan-header-4p@1: 4-pin fan header with friction-lock wall

**What it is.** The 4-position, 2.54 mm pitch, vertical through-hole fan header (Molex 47053-1000, mates with the
47054 housing): one row of square posts in a low housing, with a friction-lock wall rising behind circuits 1 to 3,
whose ramp catches the plug. A 3-pin plug fits over circuits 1 to 3 against the same wall. The pinout is per
instance (pinoutRequired), from the board's manual; the standard has no static pinout. It has no params.

**Where the numbers come from.** All are T2, from lib:molex-sd-47053-001 (SD-47053-001 rev C4, sheet 1 of 1, third
angle projection; general tolerances two places +/-0.2, one place +/-0.25): the 2.54 pitch, the 5.84 depth and the
0.65 posts (bottom view), the 10.20 length (front view), the 2.54 from the open-side face to the post centreline,
the 7.50 wall height above the housing bottom and the 1.08 from the post's wall-side face to the ramp tip (side
view), and the 47053-1000 row of the part-number table (A 3.50 tail, B 13.50 pin, C 7.50 post above the housing).
The housing height is B - A - C = 2.50; the post tips are B - A = 10.00 above the board.

**Frame.** Origin at the housing centre on the board's top surface, +y up (the insertion axis), +x along the row,
+z from the open side towards the wall. Pin 1 is at -x and the positions advance along +x: in the drawing's front
view (seen from the open side, wall behind the posts) circuit 1 is on the right, and in the recommended PCB layout
(seen from the top, wall at the top) circuit 1 is the right-hand hole. The row is at z = frontFaceToRow -
housingDepth / 2. Contacts sit at the middle of the post above the housing.

**Keying and landmarks.** Keying: the friction-lock wall behind positions 1 to 3, centred on position 2. The
`polarizing_wall` landmark, view top, is over circuit 2, halfway up the wall above the housing, and halfway in z
between the ramp tip and the back face. The front view draws the wall behind circuits 1 to 3 only (its edges are
hidden behind the posts of circuits 1 and 3), so its centre over circuit 2 is read from the drawing, not from a
dimension, and its length is not dimensioned.

**What is not sourced or left out.** The wall's length (about two pitches as drawn), its thickness and the inner
face below the ramp are not dimensioned. The polarizing peg under the housing (0.95 x 0.70, 2.30 long, at 5.08 from
circuit 1, under circuit 3, 2.16 off the row on the open side, per the bottom view and the PCB layout) is below the
board and not modelled. Other part numbers (47053-3000: A 4.00, B 13.84, C 7.34) differ in the post height; a board's
fan header may come from another maker with the same interface.

**What varies between boards.** The housing colour (often white or black), the post plating, and the maker.

**Modelling the job housing.** Draw the housing body as the node `mating-face`, housingLength x housingDepth x 2.50,
its top the mating face. Draw the friction-lock wall as the node `polarizing_wall`: a block at the back of the
housing over circuits 1 to 3 (from the x of circuit 3 to that of circuit 1), from the housing top to wallHeight,
from the ramp tip to the back face, so that it is centred on the landmark. Draw each post as a contact-tagged mesh
(buildCore gives them). Keep everything inside the envelope.
