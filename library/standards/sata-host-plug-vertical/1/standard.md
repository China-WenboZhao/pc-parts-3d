# sata-host-plug-vertical@1: SATA host signal plug, 7 positions, vertical, outline only

**What it is.** The board's SATA signal connector in its vertical (180 degree) style: an L-shaped shroud around a
tongue carrying seven contact pads, which the cable's receptacle is pushed onto from above (insertionAxis +y). The
right-angle style is sata-host-plug-right-angle@1.

**Outline only, a recorded last resort.** No public drawing of a vertical SATA plug was found
(outlineOnly.drawingSearch: eight Molex part numbers whose drawing URLs 404, the Molex right-angle drawing, and web
searches with no results). So:
- the contact count, 7, is the only sourced fact: lib:asus-manual-e25799, p. 20, item 7, the seven signals of the
  SATA 6Gb/s connector diagram;
- the pads, the tongue, the L-shaped key and the shroud are not modelled, and are unknown; keying is null, since the
  key is not dimensioned;
- the standard gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the shroud centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** Draw the shroud and its L-shaped opening only from this board's photo_measure
records, centred on the frame origin. Draw no contacts.
