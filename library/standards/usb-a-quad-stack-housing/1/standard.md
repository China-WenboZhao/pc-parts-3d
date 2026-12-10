# usb-a-quad-stack-housing@1: housing of a four-high USB Type-A stack, outline only

**What it is.** The shared body and shield of four USB Type-A receptacles stacked one above another at the rear
panel, right angle, facing out along the board plane (insertionAxis +z). Each port is its own interface, implementing
usb-a-receptacle@1 and placed inside this housing; the housing itself has no contacts: matingRole mount, gender
unknown.

**Outline only, a recorded last resort.** The housing's maker and part number are not known, and no drawing was
found (outlineOnly.drawingSearch: the Molex two-port stack, and web searches with no results). A board-mounted
housing cannot carry another housing above it, so a column of four ports is one four-high housing, not two double
stacks, and Molex SD-48406-001 does not apply. The standard cites no source and gives no envelope, mating face or
landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the housing centre, at mid-height above the board; +z out through the rear panel, +y up.

**Modelling the job housing.** Draw the housing body and its front shield only from this board's photo_measure
records, centred on the frame origin, with openings where the ports are. Draw only the housing: each port's model
draws its own cavity, tongue and contacts.
