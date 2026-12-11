# sata-host-plug-vertical@1: Serial ATA signal plug, vertical

**What it is.** The board-mounted Serial ATA 7-circuit signal connector in its vertical (180 degree) form: a shroud
around an L-shaped tongue, with seven flat blade contacts at 1.27 mm standing up along one face of the tongue. The
cable receptacle is pushed on from above (insertionAxis +y). The right-angle form is sata-host-plug-right-angle@1;
one cable receptacle mates both, so the mating interface (tongue, L leg, pitch, the contacts' place on the tongue) is
the same.

**Two sources.**
- The mating interface comes from Molex SD-47080-001 revision L1 (lib:molex-sd-47080-001), as in the right-angle
  standard: the 10.41 +/-0.08 tongue, the 1.15 +/-0.05 L leg, the 2.25 +/-0.08 from the tongue's top to the foot of
  the leg, the 1.27 pitch, 3.23 from circuit 7 (at the L-leg end) to the tongue centreline, and 1.23 +/-0.05 from the
  tongue's top to the contact surface.
- The housing is a generic candidate: Foxconn (Hon Hai) customer drawing 303-0000-2659 revision A, "7 POS. VERTICAL
  T/H, SHROUDED PLUG", LE18 series (lib:foxconn-303-0000-2659, sold by LCSC as LE18071-Z50D-4F, C426236). The board's
  own vertical SATA part is not identified, so, as fan-header-4p@1 does with Molex 47053, this drawing stands in for
  it. Foxconn draws the same interface: 10.41 +/-0.08, 1.15 +/-0.05, 2.25 +/-0.05, the boxed 1.27, 1.23 +/-0.05, and a
  boxed 3.24 against Molex's 3.23.

**Where Foxconn's numbers come from.** Page 1 of lib:foxconn-303-0000-2659, units mm, general tolerances .X +/-0.25,
.XX +/-0.20, .XXX +/-0.15:
- front view: 16.88 wide; 8.40 from the seating plane (the 1.10 end standoffs) to the mating face;
- side view: 6.45 deep;
- SECTION A-A (through the middle circuit): the 5.40 +/-0.08 cavity, from the mating face to its floor, and the 0.20
  terminal, which lies along the tongue's contact side and runs straight on into its tail;
- SECTION C-C: 4.40 +/-0.15 from the cavity floor (datum X) to the tips of the long blades (LAST CIRCUIT, the middle
  one and CIRCUIT 1), 3.90 +/-0.15 to the four short ones;
- RECOMMENDED P.C.B. LAYOUT: the 16.88 REF. x 6.45 outline; the LAST CIRCUIT, middle and CIRCUIT 1 holes in one row,
  boxed 3.50 from the outline's long edge on the tongue-top side (the four short circuits' holes are 1.50 nearer that
  edge, their tails jogged); boxed 7.62 from LAST CIRCUIT to CIRCUIT 1; boxed 2.46 from CIRCUIT 1 to the datum W peg
  hole; 2.00 from that peg to the outline's end.

**Circuit 1, the key and the numbering.** Foxconn's layout and top view are seen from above, the component side. The
L leg is at the left of the top view, and the layout puts LAST CIRCUIT (circuit 7) at the left and CIRCUIT 1 at the
right, as SD-47080-001 puts circuit 7 next to the L leg. Position p is circuit p. The drawings give no signal names,
so the standard has no static pinout (pinoutRequired: true); a board's pinout belongs to its part.json.

**Placing the tongue in the housing.**
- Along the row: circuit 1 is 16.88 / 2 - 2.00 - 2.46 = +3.98 from the housing centre, circuit 7 is 7.62 further, at
  -3.64, and the tongue centreline 3.23 beyond circuit 7, at -0.41.
- Across the row: the long blades run straight into their tails, so the contact surface is half the 0.20 terminal
  from their hole row: -3.225 + 3.50 + 0.10 = +0.375 from the housing centre. The tongue's top face is 1.23 back from
  it, at -0.855, and the foot of the L leg 2.25 further, at +1.395.
- Cross-check, scaled from the top view at 500 dpi (47.9 px/mm, not a dimension): the tongue's 10.41 extension lines
  put its centreline 0.41 to the -x side of the housing centre, and its 2.25 extension lines put its middle 0.30 to
  the +z side (against the 0.27 derived above), centred in the 4.00 cavity.

**Blade lengths.** The long, first-mate blades are circuits 1, 4 and 7, 4.40 above the cavity floor; circuits 2, 3, 5
and 6 are short, 3.90 above it. Each contact position is its blade tip on the contact surface, so each contact is its
own one-contact segment. The receptacle wipes along the blade, and no single mating point is drawn, so the tip is the
dimensioned point used.

**Frame.**
- Inserted from the top: the origin is the housing centre on the board's top surface, +y up; the envelope,
  16.88 x 8.40 x 6.45, is centred in x and z.
- +x along the row towards circuit 1; +z from the tongue's top face towards the foot of its L leg, the side the
  contacts face.
- The cavity floor is at y = 3.00 and the mating face at y = 8.40.
- The tongue runs from x = -5.615 to +4.795 and from z = -0.855 to +1.395; the L leg is x = -5.615 to -4.465.
- The contacts are at z = +0.375, x = +3.98 (circuit 1) down to -3.64 (circuit 7), with tips at y = 7.40 (long) and
  6.90 (short).

**Mating face and keying.** The mating face is the tongue's top end over its 10.41 x 2.25 extent, at y = 8.40; section
A-A draws it flush with the shroud apart from small chamfers. Keying: sata-l-tongue. The `key` landmark, view top, is
the L leg: x = -5.04, z = +0.27, halfway down the cavity (y = 5.70). Seen from above, the L-shaped opening turns 180
degrees with the plug, so the landmark is what checks a plug placed turned about the vertical axis.

**What is not sourced or left out.** The shroud's wall thicknesses, its inner lead-in, the latch window at the +x end
of the cavity (2.65 +/-0.08 from the tongue's end, R0.30) and the tongue's own thickness are not modelled. The pegs
and tails are below the board.

**Modelling the job housing.** A job model with no model.mjs gets the envelope as a block with a small block at the
key, plus the contacts, labelled estimated. A model.mjs draws the shroud, its cavity and the L-shaped tongue inside
the envelope, the tongue's top end as the `mating-face` node and the L leg as the `key` node, and includes
core.buildCore() for the contacts.

**The search.** Before this candidate:
- Molex: eight guessed salesdrawingpdf URLs, all 404 (47154-0001, 47155-0001, 67491-0020, 67491-0031, 67501-0001,
  67490-0001, 47081-4001, 47080-7001). A 404 at that pattern proves nothing: 47080-7001 is listed in SD-47080-001's
  own table. Molex's product search (search.molex.com) for "67800" and "Serial ATA High Speed Header 7 Circuits"
  found the vertical 67800-5021 and 67800-8041, both obsolete with no drawing; "Serial ATA header vertical" found
  slimline, 22-circuit host and backplane parts.
- The JLCPCB/LCSC parts API for "FOXCONN" and "LOTES" listed three vertical 7-position plugs with datasheets:
  Foxconn LE18071-Z50D-4F (this standard's source) and LOTES GAP-ABA-SAT-010 and GAP-ABA-SAT-054 ("SATA 7PIN CONN.
  WITH SHROUD, T/H, VERTICAL"), which draw the same 10.41 tongue; LOTES' were seen, not imported.
- The SATA-IO specification is sold to members only and was not fetched.
