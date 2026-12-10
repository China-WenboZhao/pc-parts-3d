# usb-c-internal-header@1: USB Type-C front panel internal connector, 20 positions, outline only

**What it is.** The vertical board connector that a case's front panel USB Type-C cable plugs into from above
(insertionAxis +y), often called Key-A. It carries one Type-C port: both SuperSpeed lane pairs, D+/D-, CC1/CC2,
SBU1/SBU2, VBUS and ground.

**Outline only, a recorded last resort.** No public drawing of the connector was found (outlineOnly.drawingSearch:
Intel internal connector documents that 404, USB-IF specifications with no internal connector, and web searches with
no results). So:
- the contact count, 20, is the only sourced fact: lib:asus-manual-e25799, p. 20, item 8, whose U5G_C7 diagram gives
  two columns of ten signals; the diagram does not number them;
- the contacts, their pitch, the housing and its key are not modelled, and are unknown; keying is null;
- the standard gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the housing centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** Draw the housing only from this board's photo_measure records, centred on the frame
origin. Draw no contacts.
