# displayport-receptacle@1: DisplayPort receptacle, right angle

**What it is.** A board-mounted, right-angle DisplayPort receptacle with 20 contacts, inserted from the side
(insertionAxis +z, out of the opening). Its opening has one chamfered corner, the key that stops a plug going in
upside down.

**Where the numbers come from.** Every dimension is read from lib:molex-sd-47272-001 (Molex SD-47272-001,
1.0 mm pitch DisplayPort receptacle assembly, sheet 1):
- the envelope: 17.79 across the front flange and 14.39 deep (top view), 6.65 high above the seating plane
  (side view); the pegs below the seating plane and the solder tails behind the rear edge are left out;
- the opening: 16.10 by 4.76 (front view), centred on the tongue centreline, which is 3.40 REF above the seating
  plane; its lower left corner (seen from the front) is chamfered 1.64 by 1.64;
- the contacts: 20 at 0.50 pitch (top view, PITCH 0.50), pins 1-19 and 2-20 each spanning 9.00 with the two sets
  0.50 apart, pin 1 on the right seen from the front, pin 11 0.50 to the right of the shell centreline.

**Frame and what is not sourced.** Origin at the envelope centre, +z out of the opening, +y up, +x to the right of a
viewer facing the opening. The drawing gives no depth for the contacts inside the opening and no height difference
between the odd and even contacts, so all 20 contacts are placed on the tongue centreline in the plane of the
opening. The drawing gives no pinout; pinoutRequired is false. The latch spring windows on the top of the shell
(4.52 from the front face) are not part of the interface.

**Keying.** The chamfered corner is the landmark key, at the midpoint of the chamfer, seen in the rear photo. A
board may mount the receptacle with the chamfer at the top; the placement's rotation turns the frame.

**What varies between boards.** The shell finish, the flange and EMI fingers, any I/O shield frame around the port
and whether the receptacle sits upside down.

**Modelling the job housing.** Draw the shell front, with the opening and its chamfer, as the node mating-face in the
plane z = envelopeDepth / 2; draw the chamfer as the node key; keep everything inside the envelope; draw the 20
contacts at the standard's contact positions.
