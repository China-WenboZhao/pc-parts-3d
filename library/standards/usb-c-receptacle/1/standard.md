# usb-c-receptacle@1: USB Type-C receptacle interface

**What it is.** The mating interface of one USB Type-C receptacle: the shell opening, the tongue and its 24
contacts, A1-A12 on one side and B1-B12 on the other, with the full-featured pin assignment. Source:
lib:usb-type-c-spec-r2-0, the USB Type-C Cable and Connector Specification, Release 2.0, August 2019, section 3.2.
The receptacle's own body, mounting tabs and tails, and any housing around it are the job model's.

**Where the numbers come from.** Figure 3-1, USB Type-C Receptacle Interface Dimensions (pp. 42-44):
- p. 42, front view: shellWidth 8.34 +0.06/-0.02 (SHELL OPENING);
- p. 42, Section A-A: tongueWidth 6.690 +0.045/-0.055 (datum C its centre line), tongueLength 4.45 ±0.10 from
  datum A (the back of the cavity), contactPitch basic 0.5 (SIGNAL CONTACT PITCH), contactOffset basic 1.75 from
  datum C to the third contact of a row, contactWidth 24X 0.25 ±0.04, signalContactLength 16X 3.50 ±0.15 from
  datum A, powerContactExtension 8X 0.50 ±0.20, and shellLength (6.20) REFERENCE LENGTH, which section 3.2.1 note 7
  (p. 40) gives as 6.20 ± 0.20 mm. The contact position tolerance ⌖ 0.08 A B C (BOTH SIDES) gives the ±0.04 of the
  two basic dimensions;
- p. 44, Section C-C: shellHeight 2.56 ±0.04 (SHELL), tongueRootThickness 1.20 ±0.05, tongueRootLength 2X 1.62
  +0.05/-0.10 (and 2X 1.37 to the start of the step); Detail D: contactSpan 12X 0.70 ±0.05 (SIGNAL CONTACTS), the
  contacts 24X 0.05 ±0.03 proud of the (0.60) plastic.
Where a tolerance is unequal, the larger side is recorded and the locator gives both. The count per row, 12, follows
from the basic dimensions: the third contact at 1.75 and the 0.5 pitch put the first at 2.75 from datum C, and the row
is symmetric about it, 2 x 2.75 / 0.5 + 1 = 12, which the 24X contact callout confirms. Section A-A's alternate
dimensions on p. 43 (non-conductive or no shell: 16X 3.45 ±0.10, 4X 0.20, 4X 0.35) are not used.

**Frame.** Insertion from the side, along +z. Origin at the centre of the shell opening, which is the tongue's
centre too: the shell and the tongue are both positioned to A B C. +x to the right looking into the opening, +y
towards the A side, z from datum A (z = -3.10) to the front of the shell (z = +3.10). The envelope is the inside of
the shell, 8.34 x 2.56 x 6.20 mm; the mating face is the opening at z = +3.10 (its racetrack ends lie inside that
box).

**Positions and the A/B mapping.** Segment 1, positions 1-12, is A1-A12 on the +y contact surface (y = +0.35), left
to right from x = -2.75 to +2.75 at 0.5. Segment 2, positions 13-24, is B1-B12 on the -y surface (y = -0.35), from
B1 at x = +2.75 to B12 at x = -2.75. So position n is An for n <= 12 and B(n - 12) above; B1 lies under A12 and B12
under A1, as the front view's callouts on p. 42 show (SIGNAL CONTACT A1 upper left, A12 upper right, B12 lower left,
B1 lower right). Every contact sits at z = (1.62 + 3.50) / 2 - 3.10 = -0.54, the middle of the exposed signal contact
between the root step and the signal contacts' front end; the GND and VBUS contacts reach 0.50 further towards the
tip, so a job model draws that extra length as a separate, untagged mesh to keep each contact mesh centred on its
position. buildCore() draws the 24 contacts as 0.25 x 0.25 x 1.88 mm boxes.

**Keying.** keying is null, so the contract states "none": the Type-C interface is reversible by design. The plug
enters either way up, and a 180° turn about the insertion axis maps A1-A12 onto B1-B12 and the shell and tongue onto
themselves; the side latch notches (2X 1.7 and 2X 3.2 from datum A) are on both sides of the tongue. There is no
asymmetric feature a photo could fix the orientation by, so there is no key landmark.

**Pinout.** pinoutRequired is true, and the standard gives the static pinout of Table 3-4, USB Type-C Receptacle
Interface Pin Assignments (p. 68), the full-featured receptacle: A1 GND, A2 TXp1, A3 TXn1, A4 VBUS, A5 CC1, A6 Dp1,
A7 Dn1, A8 SBU1, A9 VBUS, A10 RXn2, A11 RXp2, A12 GND; B1 GND, B2 TXp2, B3 TXn2, B4 VBUS, B5 CC2, B6 Dp2, B7 Dn2,
B8 SBU2, B9 VBUS, B10 RXn1, B11 RXp1, B12 GND. Directions are relative to the board, as a host (source) port, as on a
motherboard: TX output and RX input (Table 3-4 names them from the receptacle side), VBUS output, GND reference, CC,
SBU and D+/D- bidirectional. A USB 2.0-only receptacle (Table 3-5, p. 69) leaves A2, A3, A10, A11, B2, B3, B10 and B11
unconnected, and a sink or dual-role port takes VBUS in; neither matches this pinout and each needs its own version.

**What varies between boards.** The mounting (vertical, right angle or mid-mount; section 3.2.1 item 1), the shell's
outer form and tabs, the EMC springs or bumps on the shell, the tongue colour, and which way up the A side faces.

**Modelling the job housing.** Draw, inside the envelope: the shell opening as the node mating-face, a thin
racetrack frame or dark plate spanning 8.34 x 2.56 mm in the plane z = +3.10; the tongue, 6.69 wide, from z = -3.10
to -3.10 + 4.45 = +1.35, 0.60 thick over the contact section and 1.20 thick over its first 1.37-1.62 mm; the 24
contacts from buildCore() or at the positions contacts() gives. The shell's outer metal and the board's I/O housing
lie outside this envelope and need their own model.
