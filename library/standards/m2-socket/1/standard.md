# m2-socket@1: M.2 card socket, keyed, 4.2 mm height

**What it is.** The board-mounted M.2 (NGFF) socket for a double-sided card. It has 75 contact positions at 0.50 mm
in two staggered rows: the odd positions 1-75 in the upper row and the even positions 2-74 in the lower row. The 8
positions at the key are left out, so 67 are populated (note 6: "THE ACTUAL PIN QUANTITY IS ONLY 67 POS. FOR KEY
TAKING OUT 8 POS."). The numbers come from TE Connectivity customer drawing C-2199230 revision B4
(lib:te-2199230). The key ID is the one param, `key`: M or E. The drawing's table also covers keys A and B, but this
standard declares only M and E.

**Where the numbers come from.**
- Sheet 1, top view: the basic 0.5 pitch in each row and the basic 2.5 between the contacts of a row either side of
  the key. PIN 1 and PIN 75 are labelled on the row whose tails leave at the rear, PIN 2 and PIN 74 on the row whose
  tails leave at the front.
- Sheet 1, front view: the 21.9 +/-0.1 housing, the 20.15 +/-0.05 SLOT WIDTH (centred, 2X 0.88 REF) and the 1.1 REF
  key width.
- Sheet 1, side view: 7.75 from the front of the lower lip to the rear face, 2.5 from the lip to the solder peg, and
  4.2 MAX above datum A (the seating plane).
- Sheet 1, section view (25 deg +/-5 deg INSERTION ANGLE):
  - 2.48 REF from the seating plane to the slot bottom;
  - 0.92 REF from there to the upper lip;
  - 2.94 REF to the card plane;
  - 1.75 from the peg to the slot back wall.
  The section also shows that the front tails feed the lower contacts and the rear tails the upper ones, so the odd
  row is the upper row.
- Sheet 2, table, by key ID: DIM. A, B, C, D, F and G.
  - Key M: 14.0, 2.0, 14.0, 1.5, 1.375 and 1.125.
  - Key E: 5.5, 10.5, 5.0, 10.5, 1.125 and 1.375.
  - A is PIN 1 to the last odd contact before the key and B the first odd contact after it to PIN 75. C and D are the
    same for the even row from PIN 2 to PIN 74. F and G run from the last odd and the last even contact before the
    key to the key centreline.

General tolerances: 1 place +/-0.30, 2 places +/-0.20, 3 places +/-0.10; the boxed values are basic (tolerance 0).

**Derived values.**
- PIN 1 sits at -(A + 2.5 + B) / 2 = -9.25, and the key at PIN 1 + A + F: +6.125 for M, -2.625 for E.
- These agree with the table's DIM. E: -6.125 and 2.625 from the connector centreline, where minus means the key is
  on the PIN 75 side (note 8).
- PIN 2 sits at key - G - C, 0.25 past PIN 1, which is the row stagger.
- The counts and the gap come from the same dimensions. The odd row holds (A + 2.5 + B) / 0.5 + 1 = 38 positions and
  the even row (C + 2.5 + D) / 0.5 + 1 = 37. The missing positions follow the last contact of either row before the
  key, 2.5 / 0.5 - 1 = 4 per row: 59-66 for key M and 24-31 for key E.

**Not dimensioned.** The contact points' depth along the slot and their unmated heights are not given.
- The upper row sits at the upper lip (2.48 + 0.92 above the board) and the lower row at the slot bottom (2.48).
- Both rows sit midway between the slot back wall and the solder peg line. The section view shows the contact points
  between them.

**Insertion.** The card enters the slot mouth at 25 deg +/-5 deg and is then pressed flat. At rest it lies in the
card plane, 2.94 above the board, along the slot. The mating direction is therefore along the slot: insertion
axis +z, the slot mouth facing +z. As for any part inserted from the side, the envelope is centred on the origin in
x, y and z.

**Frame.**
- +x runs from PIN 1 to PIN 75, +y points up and +z points out of the slot mouth.
- The envelope is 21.9 x 4.2 x 7.75. The board's top surface is at y = -2.1 and the front of the lower lip at
  z = +3.875.
- The peg line is at z = 3.875 - 2.5 = 1.375 and the slot back wall at 1.375 - 1.75 = -0.375. The contacts sit at
  z = 0.5.
- The mating face is the slot mouth, the 20.15 slot width between y = 0.38 and 1.30, in the plane of the front of
  the lower lip.

**Landmarks and keying.** One landmark, `key`, seen from the top.
- It is the rib across the slot at the key centreline, at the card plane (y = 0.84), midway between the slot back
  wall and the front of the lower lip (z = 1.75), within half the key width (0.55).
- The keying is `m2-key-m` or `m2-key-e`, from the param.
- The socket is inserted from the side, so no missing_contact landmarks are derived. The missing positions are in
  `contacts().missing`.

**What varies between boards.** The key ID, the housing colour, the card length and its standoff or latch position.
The standoff or latch is a separate part, not this interface. A heatsink may cover the socket.

**Modelling the job housing.**
- Draw a body 21.9 x 4.2 x 7.75 centred on the origin, with the upper lip's rounded nose and the lower lip in front
  of it.
- Draw the slot mouth as the node `mating-face`, for example a dark plate over the 20.15 x 0.92 opening whose front
  lies at z = +3.875.
- Draw the key rib as the node `key`: 1.1 wide, filling the slot height, from the back wall to the front of the
  lower lip.
- Draw the 67 contacts as small meshes tagged `{featureType: 'contact', contactPosition}`. The drawing gives no
  contact size; keep them well inside the 0.25 stagger.
