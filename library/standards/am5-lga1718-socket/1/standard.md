# am5-lga1718-socket@1: AMD Socket AM5 (LGA 1718), outline only

**What it is.** The AMD Socket AM5 CPU socket, a land grid array socket whose spring contacts meet the lands of the
processor package, which is lowered onto it from above (insertionAxis +y).

**Outline only, a recorded last resort.** No public drawing of the socket, its load frame or its contact field was
found (outlineOnly.drawingSearch lists every attempt: AMD's thermal design guide behind a bot check, AMD document
URLs that 404, a TE socket drawing of another socket, and web searches that returned no results). So:
- the contact count, 1718, is the only sourced fact: lib:amd-computex-2022-am5 (AMD's COMPUTEX 2022 press release,
  "a 1718-pin LGA design");
- the contacts, their pitch and the contact field are not modelled, and are unknown;
- the standard gives no envelope, mating face or landmark; the socket's orientation notches and pin-1 marker are not
  sourced, so keying is null.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the socket centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** Draw the socket body, load frame and retention parts only from this board's
photo_measure records, centred on the frame origin. Draw no contacts.
