# usb-a-receptacle@1: USB Standard-A receptacle interface, one port

**What it is.** The mating interface of one USB Standard-A receptacle port: the shell opening, the contact tongue
and the contacts. Param contacts: 4 for a USB 2.0 Series "A" receptacle, 9 for a USB 3.x SuperSpeed Standard-A
receptacle, which keeps the four USB 2.0 contacts and adds five. One instance is one port: a stacked housing of two
or more ports, its shell and its flanges are the job model's, not this standard's.

**Where the numbers come from.**
- lib:usb-2-0-specification, Universal Serial Bus Specification Revision 2.0, chapter 6. Figure 6-7, USB Series "A"
  Receptacle Interface and Mating Drawing (PDF p. 123, printed p. 95) gives, front view: the opening 12.50 ± 0.10 by
  5.12 ± 0.10, the tongue 11.10 ± 0.10 wide (datum C) and 1.84 ± 0.05 thick (datum B), contacts 1 and 4 at
  3.50 ± 0.05 and contacts 2 and 3 at 1.00 ± 0.05 from the C Center Line, contact width 1.00 ± 0.05; side view: the
  cavity 8.88 ± 0.20 deep from its back to the receptacle face (datum A), the tongue 8.38 ± 0.08 long from the back,
  and the contact point 4.98 ± 0.25 from the back. Table 6-1 (PDF p. 122, printed p. 94) gives the contact numbers.
- lib:molex-sd-48406-001, Molex SD-48406-001 rev B1 (48406-0003, USB 3.0 Standard-A, through hole, double stack,
  right angle, contact height 4.13). Its front view repeats 12.50±0.1, 5.12±0.10 and 1.84±0.05, and places contacts
  5-9 by the tails drawn under them: 8.00 between 9 and 5 and 4.00 between 8 and 6, symmetric about the centre line
  through 7 (general tolerance 2 PLACES ± 0.2). Its pin table gives the functions of all nine.

The tongue position: neither drawing gives a number for it, but in both views of Figure 6-7 the tongue's contact
face is drawn on the Center Line of 5.12, and the PCB is 4.13 REF below that line. So the tongue fills the half of
the opening away from the board, from y = 0 to y = 1.84.

Not in the sources, so not in the standard: the depth (z) and width of contacts 5-9, which SD-48406-001 does not
dimension (the USB 3.x Legacy Cable and Connector Specification, which does, could not be fetched; see the drawing
search record); the shell's outer size and wall thickness for one port; the port pitch in a stack. The 9-contact
combination therefore puts contacts 5-9 at the same depth as the USB 2.0 contact point, a convention, and the
envelope is the opening cavity only. There is no buildCore(), as the geometry of contacts 5-9 is not sourced.

**Frame.** Insertion from the side, along +z. Origin at the centre of the opening: x across the opening, +x to
the right looking into the receptacle; +y away from the board, towards the tongue; z along the cavity, from its back
at z = -4.44 to the receptacle face at z = +4.44. The envelope is the cavity, 12.50 x 5.12 x 8.88 mm; the mating face
is the opening at z = +4.44.

Contacts lie on the tongue's contact face (y = 0) at the contact point, z = 4.98 - 4.44 = +0.54. Numbering, looking
into the opening (Figure 6-7 and the SD-48406-001 front view): 1, 2, 3, 4 left to right at x = -3.50, -1.00, +1.00,
+3.50; with 9 contacts, 5, 6, 7, 8, 9 right to left at x = +4.00, +2.00, 0, -2.00, -4.00. The layout is given as
segments numbered continuously: [1], [2, 3], [4], and [5..9].

**Landmarks and keying.** keying is "tongue-offset": a Standard-A plug enters only with its contacts facing the
tongue's contact face, and the tongue's offset from the opening centre is what a photo shows. The landmark key is the
tongue's centre, at [0, +0.92, -0.25] mm, view rear (through the opening). Its toleranceMm is 0.46, half the offset,
so a tongue drawn on the centre line or on the board side of the opening fails the landmark check.

**Pinout.** pinoutRequired is false, and there is no static pinout: a static pinout must cover exactly the populated
positions of every combination, and the 4- and 9-contact combinations differ. For reference, Table 6-1 of USB 2.0:
1 VBUS, 2 D-, 3 D+, 4 GND, shell Shield. SD-48406-001 pin table: 1 VBUS, 2 D-, 3 D+, 4 GND, 5 StdA_SSRX-,
6 StdA_SSRX+, 7 GND_DRAIN, 8 StdA_SSTX-, 9 StdA_SSTX+, shell Shield (10-18 repeat 1-9 in the upper port).
Relative to a host board: VBUS output, D- and D+ bidirectional, GND and GND_DRAIN reference, SSRX input, SSTX
output. A board whose manual gives a port's pinout can state it per instance only under a standard with
pinoutRequired true; this one does not ask for it.

**What varies between boards.** The housing: single, double or triple stack, or stacked with RJ45; the shell's
outer size, flanges and spring tabs; the tongue colour (black for USB 2.0, blue or teal for SuperSpeed by
convention); through hole or SMT tails. None of these is part of the interface.

**Modelling the job housing.** Draw, inside the envelope: the opening as the node mating-face, a thin frame or dark
plate spanning 12.50 x 5.12 mm in the plane z = +4.44; the tongue as the node key, 11.10 x 1.84 mm, from z = -4.44
to z = +3.94 (8.38 long), filling y = 0 to +1.84; the contacts at the positions contacts() gives, each a mesh tagged
featureType contact with its contactPosition, on the tongue's contact face. The board-specific shell and the stack
around the ports lie outside this envelope and need their own model.
