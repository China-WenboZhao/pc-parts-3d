# ddr5-dimm-socket@1: DDR5 288-pin DIMM socket, outline only

**What it is.** A vertical, board-mounted socket for a DDR5 dual in-line memory module. The module's card edge is
pushed into the slot from above (insertionAxis +y), and the latches at the slot ends hold it.

**Outline only, a recorded last resort.** No public drawing of a DDR5 DIMM socket was found
(outlineOnly.drawingSearch lists every attempt: Amphenol drawings refused with 403, Molex drawing URLs that 404, a TE
drawing of a DDR4 SODIMM socket, TE errors, and a web search that returned no results; JEDEC's module outline needs a
login). So:
- the contact count, 288, is the only sourced fact: lib:asus-manual-e25799 (manual E25799 p. 15, where each slot is
  labelled "288-pin module"; the socket has a contact for each pin of the module);
- the contacts, their pitch, the key position and the latches are not modelled, and are unknown; keying is null;
- the standard gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the slot centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** Draw the slot body and its latches only from this board's photo_measure records,
centred on the frame origin. Draw no contacts.
