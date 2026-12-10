# m2-socket-wifi@1: M.2 socket for a wireless module, key unknown, outline only

**What it is.** An M.2 card socket that holds a wireless (Wi-Fi and Bluetooth) module, inserted along the board plane
(insertionAxis +z, out of the socket). m2-socket@1 models M.2 sockets with key M or E from TE C-2199230, but it needs
the key as a param, and for this socket no source states it.

**A recorded degradation.** The key decides which positions are populated (and a socket can carry two keys), so with
the key unknown the contact count is unknown too. An outline-only connector must state a sourced contact count, so
this standard is recorded as a contactless part, matingRole mount and gender unknown, with its key and contacts
unknown. That is a gap in the rules, listed in .superpowers/plan5/workflow-gaps.md; it is not a claim that the
socket has no contacts. The key is not guessed.

**Outline only, a recorded last resort.** outlineOnly.drawingSearch lists what was tried: the TE drawing, which cannot
be used without a key, the board's manual, which states no key, and web searches with no results. The standard cites
no source and gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. When a source states the key, implement m2-socket@1 with that key
instead.

**Frame.** Origin at the socket centre, at mid-height above the board; +z out of the socket toward the module, +y up.

**Modelling the job housing.** Draw the socket body only from this board's measurements, centred on the frame
origin. Draw no contacts.
