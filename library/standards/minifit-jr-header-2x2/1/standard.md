# minifit-jr-header-2x2@1: Mini-Fit Jr. style vertical power header, 4 circuits, outline only

**What it is.** A vertical, shrouded 2 x 2 power header of the Mini-Fit Jr. style, such as a board's 4-pin +12 V CPU
power connector. The cable's receptacle is pushed in from above (insertionAxis +y) and latches on the shroud.

**Outline only, a recorded last resort.** minifit-jr-header@1 is written from Molex SDA-44206-001, whose circuit
table covers 8 and 24 circuits, so it cannot give the 4-circuit housing. No drawing of a 4-circuit header was found
(outlineOnly.drawingSearch: Molex part numbers whose drawing URLs 404, the SDA-44206-001 drawing again, and web
searches with no results). So:
- the contact count, 4, is the only sourced fact: lib:asus-manual-e25799, p. 18, the CPU_12V_2 diagram, two
  columns of two;
- the pins, their pitch, the shroud, the latch and the polarising shapes of the cavities are not modelled, and are
  unknown; keying is null;
- the standard gives no envelope, mating face or landmark, and takes no params: the 2 x 2 arrangement is its title.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the shroud centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** Draw the shroud and its latch only from this board's photo_measure records, centred
on the frame origin. Draw no contacts.
