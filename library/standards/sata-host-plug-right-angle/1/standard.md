# sata-host-plug-right-angle@1: Serial ATA signal plug, right angle

**What it is.** The board-mounted Serial ATA 7-circuit signal connector in its right-angle form. A shroud holds an
L-shaped tongue, with seven flat blade contacts at 1.27 mm on its underside. The mating face is perpendicular to the
board, and the cable receptacle slides on along the board (insertion axis +z). The numbers come from Molex sales
drawing SD-47080-001 revision L1 (lib:molex-sd-47080-001), "SATA SYSTEM PLUG, PEG INSERT TYPE WITH SHROUD". That
drawing is stamped PRE-RELEASE REFERENCE USE ONLY. It is a right-angle part: SECTION B-B and SECTION C-C show the
terminals running parallel to the board from the mating face and turning down 90 degrees into the board. The
vertical plug is a different standard.

**Where the numbers come from.**
- Sheet 1, front view:
  - the 10.41 +/-0.08 tongue;
  - 3.64 from the tongue's right end to the housing side;
  - 5.85 housing height;
  - 2.75 from the housing top to the tongue top, so the tongue top is 3.10 above the board;
  - 2.25 +/-0.08 from the tongue top to the foot of its L leg;
  - the L leg 1.15 +/-0.05 wide.
- Top view: 17.54 x 11.56.
- Bottom view:
  - the 1.27 pitch and the 7.62 span;
  - 3.23 from the contact at the L-leg end to the tongue centreline (datum B);
  - the 5.40 from the mating face to the rear of the open cavity where the blades start;
  - the pegs 2.90 and 1.90 in from the sides.
- SECTION B-B (through circuit 4): 1.23 +/-0.05 from the tongue top to the contact surface, and 4.75 +/-0.15 from
  the cavity rear to the tip of a long blade.
- SECTION C-C (through circuit 6): 4.25 +/-0.15 to the tip of a short blade.
- Sheet 2, RECOMMENDED P.C.B LAYOUT: the basic 1.27 and 7.62 pitch, and the CIRCUIT 1 mark.

General tolerance (2 places) +/-0.15.

**Circuit 1 and the numbering.** Sheet 2's layout marks CIRCUIT 1 at the right-hand end of the row, 2.56 from the
right peg hole, with the P.C.B EDGE (the mating side) at the bottom. That view is from the component side. Its peg
margins match the top and front views: 3.0 and 2.0 to the connector profile, against 2.90 and 1.90 to the housing
sides. A view from the solder side would mirror them. So, looking into the mating face with the board below:
- circuit 1 is the right-hand contact, at the end away from the L leg;
- circuit 7 is the contact next to the L leg, 3.23 left of the tongue centreline.
Position p is circuit p. The drawing gives no signal names, so the standard has no static pinout
(pinoutRequired: true). A board's pinout belongs to its part.json.

The three cross-checks agree:
- the 3.64 and the 17.54 put the tongue centreline 0.075 left of the housing centre;
- the 3.23 puts the contact row centre 0.505 right of the housing centre;
- the pegs (2.90 and 1.90 from the sides, 12.74 apart) have their midpoint 0.50 right of it, and sheet 2 centres the
  pads between the pegs (2.56 each side).

**Blade lengths.** Circuits 1, 4 and 7 are the long, first-mate blades: drawn long in the bottom view and dimensioned
4.75 in SECTION B-B. Circuits 2, 3, 5 and 6 are short: 4.25 in SECTION C-C. Each contact position is its blade tip,
on the contact surface 1.23 below the tongue top. So the long blades sit 0.50 nearer the mating face, and each
contact is its own one-contact segment. The receptacle wipes along the blade, and the drawing gives no single
mating point, so the tip is the dimensioned point used.

**Frame.**
- Inserted from the side, so the envelope (17.54 x 5.85 x 11.56) is centred on the origin in x, y and z.
- The board's top surface is at y = -2.925, and the mating face is at z = +5.78.
- +x is to the right looking into the mating face with the board below, as in the front view.
- The tongue runs from x = -5.28 to +5.13 and from y = -2.075 to +0.175.
- The contacts are at y = -1.055, x = +4.315 (circuit 1) down to -3.305 (circuit 7).
- The mating face is the front face of the tongue over that box. The drawing shows it flush with the housing front
  apart from small chamfers.

**Landmarks and keying.** One landmark, `key`, seen from the top. It is the tongue's L leg at the -x end:
- 1.15 wide, at x = -4.705;
- the full tongue height, centred at y = -0.95;
- the cavity depth, centred at z = 5.78 - 5.40 / 2 = 3.08;
- within half the pitch.
The keying is `sata-l-tongue`.

**What varies between boards.** The housing colour and any latch window, and the port's position and the direction
it faces on the board. On a board with stacked ports the housings are separate parts.

**Modelling the job housing.**
- Draw the shroud 17.54 x 5.85 x 11.56 centred on the origin, with the open cavity 5.40 deep behind the mating face.
- Draw the tongue's front as the node `mating-face`: 10.41 x 2.25 with the L leg, whose front lies at z = +5.78.
- Draw the L leg as the node `key`: legWidth wide, the full tongue height, from the cavity rear to the mating face.
- Draw the seven blades tagged `{featureType: 'contact', contactPosition}` at the positions `contacts()` gives. The
  bottom view gives the blade width, 0.84 +/-0.05.
