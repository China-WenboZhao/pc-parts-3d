# wifi-antenna-jack@1: rear-panel Wi-Fi antenna jack, connector type unknown, outline only

**What it is.** A jack on the rear I/O panel that a Wi-Fi antenna's cable plugs into along the board plane
(insertionAxis +z, out of the panel). On the ASUS boards it serves, the manual says only that it takes the bundled
ASUS WiFi Q-Antenna.

**A recorded degradation.** The connector type is not stated anywhere (a coaxial jack of some kind, but which one is
unknown), so neither its contact count nor its gender has a source. An outline-only connector must state a sourced
contact count, so this standard is recorded as a contactless part, matingRole mount and gender unknown, with its
contacts unknown. That is a gap in the rules, listed in .superpowers/plan5/workflow-gaps.md; it is not a claim that
the jack has no contacts.

**Outline only, a recorded last resort.** No drawing was found (outlineOnly.drawingSearch: a Molex SMA jack drawing
that cannot be tied to this port, the board's manual, which names no type, and web searches with no results). The
standard cites no source and gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version, with its real role, gender and
contact count, when the type and a drawing are found.

**Frame.** Origin at the jack centre, at mid-height above the board; +z out through the rear panel, +y up.

**Modelling the job housing.** Draw the jack only from this board's photo_measure records, centred on the frame
origin. Draw no contacts.
