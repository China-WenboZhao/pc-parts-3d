# hdmi-a-receptacle@1: HDMI type A receptacle, right angle SMT

**What it is.** A board-mounted, right-angle HDMI type A receptacle with 19 contacts, inserted from the side
(insertionAxis +z, out of the opening). The opening is a trapezoid: its two lower corners are bevelled, which keys
the plug.

**Where the numbers come from.** Every dimension is read from lib:te-1747981 (TE C-1747981, HDMI 19 position
receptacle assembly, SMT type, sheet 6, connector without flange type; sheets 1-4 are the part table and packing):
- the envelope: 15 wide and 11.55 deep (top view), 6.08 high above the seating plane (side view); the solder tails
  behind the shell are left out;
- the opening: 14 REF wide at its upper edge and 4.55 REF high (front view), centred on the tongue centreline, which
  is 3.3 above the seating plane;
- the contacts: 19 at 0.5 pitch (top view, tail pitch 0.5 typical); odd #1-#19 span 9 REF and even #2-#18 span
  8 REF, both centred on the connector centreline, #1 on the right seen from the front.

**Frame and what is not sourced.** Origin at the envelope centre, +z out of the opening, +y up, +x to the right of a
viewer facing the opening. The drawing does not dimension the bevels of the opening, the heights of the upper (odd)
and lower (even) contact sides of the tongue, or how deep the contacts sit; all 19 contacts are placed on the tongue
centreline in the plane of the opening. The drawing gives no pinout; pinoutRequired is false. Sheet 5 (the flange
type) is not used.

**Keying.** The landmark key is the middle of the narrow lower edge of the opening, between the two bevels, seen in
the rear photo. It tells the receptacle from one mounted upside down.

**What varies between boards.** The shell finish, a flange or EMI fingers, any I/O shield frame around the port.

**Modelling the job housing.** Draw the shell front, with the trapezoid opening, as the node mating-face in the plane
z = envelopeDepth / 2; draw the narrow lower edge of the opening as the node key; keep everything inside the
envelope; draw the 19 contacts at the standard's contact positions.
