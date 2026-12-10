# cr2032-holder@1: CR2032 coin cell holder, horizontal, outline only

**What it is.** A holder soldered flat on the board that keeps a CR2032 coin cell, pushed in from above (insertionAxis
+y) under a side clip. It mates no cable or card of the PC, only the cell; its two cell contacts (the clip and the pad
under the cell) are not a connector interface here, so it is recorded as a contactless part: matingRole mount, gender
unknown, no contact count. This is a recorded degradation (see .superpowers/plan5/workflow-gaps.md): the schema has
no role for a holder whose contacts are unknown.

**Outline only, a recorded last resort.** The holder's maker and part number are not known, and no drawing of it was
found (outlineOnly.drawingSearch: a Keystone catalogue page of a different retainer style, an MPD datasheet that 404s,
a Linx page with no drawing, and web searches with no results). The standard cites no source and gives no envelope,
mating face or landmark. The holder's ring, clip and contacts are unknown.

An interface implementing it reaches at most T1. Upgrade it with a new version when the part and its drawing are
found.

**Frame.** Origin at the holder centre in the board plane, +y up from the board.

**Modelling the job housing.** Draw the ring, clip and cell only from this board's photo_measure records, centred
on the frame origin.
