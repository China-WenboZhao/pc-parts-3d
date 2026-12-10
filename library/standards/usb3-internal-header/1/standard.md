# usb3-internal-header@1: USB 3.0 internal connector board header

**What it is.** The motherboard side (USB3 ICC A) of the Intel USB 3.0 internal connector: a vertical, shrouded
board header with 20 positions at 2.00 mm in two rows of ten. Position 20 has no pin, so there are 19 pins, and a
slot in one long wall keys the cable plug. One header carries two USB 3.0 ports. Source: lib:intel-usb3-internal-connector-1-0,
the Intel USB 3.0 Internal Connector and Cable Specification, Revision 1.0, August 20, 2010.

**Numbering.** Figure 2-1, USB3 ICC pin numbering (p. 8): pins 1 to 10 run left to right along one row, pin 11 sits
beside pin 10, pins 11 to 19 run back right to left along the other row, and position 20, beside pin 1, is removed.
Figure 3-1 (p. 17) labels the same corners: PIN 1, PIN 2 and PIN 10 on the row next to the key wall, PIN 11 and
"PIN 20 REMOVED" on the other row, and the recommended P.C.B. layout has 19 holes with none at position 20. In
layout.mjs terms this is the zigzag numbering on a grid of 2 rows (along z) by 10 columns (along x). The transposed
grid (10 rows by 2 columns) would describe the same pins only after a 90° turn, and does not match the drawing's
orientation.

**Where the numbers come from.** All from Figure 3-1, Header interface dimensions, pp. 17-18:
- pitch 2.00 TYP. both ways, pinSpan 18.00 (pin 1 to pin 10), housingLength 22.65 and housingWidth 7.00: plan view,
  front view and the recommended P.C.B. layout, whose note TOLERANCE IS ±0.05 gives their tolerance;
- cavityLength 20.85 and cavityWidth 5.40 (inside the shroud), housingHeight 8.30 Max (board to mating face) and
  keyWidth 2.40 (the key slot on the centre line): plan and front views, with no tolerance stated; the standard
  records 0.01 mm, the reading resolution, and housingHeight is a maximum, not a nominal;
- cavityDepth 4.30 (shroud floor to mating face), pinLength 4.00 (shroud floor to pin tip) and pinWidth 0.40 ± 0.05
  TYP.: Section D-D on p. 18.
The column count is pinSpan / pitch + 1 = 10; the row count is two, from the two rows of Figures 2-1 and 3-1.

Not used, and not needed for the interface: the four retention windows (DETAIL F, 4X, 4.43 TYP. from the centre
line, 2.00 / 2.80), Detail G (1.30, 0.15, 0.10), the hole diameter 0.80 TYP. of the P.C.B. layout, and the cable plug
of Figures 3-2 and 3-3.

**Frame.** Origin at the housing centre on the board's top surface, +y up; insertion is from the top, along y.
Columns along +x: pin 1 at x = -9.00, pin 10 at x = +9.00. Row 0 (pins 1-10) at z = -1.00, beside the key wall;
row 1 (pins 11-19, and the removed position 20 at x = -9.00) at z = +1.00. Seen from the top with +x to the right,
-z is at the top of the picture, so the header reads as in Figure 3-1: pin 1 at the upper left and the key slot in
the upper wall. The contacts sit at the middle of the exposed pin: y = housingHeight - cavityDepth + pinLength / 2
= 6.00 mm. The envelope is the housing, 22.65 x 8.30 x 7.00 mm; the mating face is its top outline at y = 8.30.

**Landmarks and keying.** keying is "shroud-key-slot". The landmark key sits at the top of the key slot, at
[0, 8.30, -3.10] mm, half way through the -z wall (between the outer 7.00 and inner 5.40 widths), view top. The
removed position gives missing_contact:20 at [-9.00, 6.00, +1.00] mm. Both mark the same orientation, so either one
fixes which way round the header was placed.

**Pinout.** pinoutRequired is true, but the standard gives no static pinout: Table 2-1 (p. 9) gives the A-side
assignment, the same as most boards' manuals except pin 10, which Table 2-1 names ID (Over Current Protection)
where some board manuals print GND. Each instance states its board manual's pinout in part.json. Table 2-1: 1 Vbus,
2 IntA_P1_SSRX-, 3 IntA_P1_SSRX+, 4 GND, 5 IntA_P1_SSTX-, 6 IntA_P1_SSTX+, 7 GND, 8 IntA_P1_D-, 9 IntA_P1_D+, 10 ID,
11 IntA_P2_D+, 12 IntA_P2_D-, 13 GND, 14 IntA_P2_SSTX+, 15 IntA_P2_SSTX-, 16 GND, 17 IntA_P2_SSRX+,
18 IntA_P2_SSRX-, 19 Vbus.

**What varies between boards.** Housing colour, the exact height (8.30 is a maximum), the retention window and
standoff details, straight or right-angle mounting, and the printed label. A board manual may draw the header turned
by 90° (pin 1 at the bottom of a column); that is the instance's placement rotation, not a different numbering.

**Modelling the job housing.** Draw the shroud as a 22.65 x 7.00 mm box of the board's measured height (no more
than 8.30 mm), hollowed to the 20.85 x 5.40 mm cavity down to the floor 4.30 mm below the top. Name the top rim
mating-face. Draw the key slot, 2.40 mm wide on the centre line in the -z wall, as the node key, centred on the
landmark. Draw the 19 pins (buildCore() gives them) and leave position 20 empty.
