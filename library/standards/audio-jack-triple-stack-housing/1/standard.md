# audio-jack-triple-stack-housing@1: housing of a stack of three 3.5 mm audio jacks, outline only

**What it is.** The shared body of three 3.5 mm audio jacks stacked one above another at the rear panel, right angle,
facing out along the board plane (insertionAxis +z). Each jack is its own interface, implementing audio-jack-3p5@1
and placed inside this housing; the housing itself has no contacts: matingRole mount, gender unknown.

**Outline only, a recorded last resort.** The housing's maker and part number are not known, and no drawing was
found (outlineOnly.drawingSearch: the Same Sky single-jack datasheet, a Same Sky URL that 404s, and web searches with
no results). The standard cites no source and gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the housing centre, at mid-height above the board; +z out through the rear panel, +y up.

**Modelling the job housing.** Draw the housing body only from this board's photo_measure records, centred on the
frame origin, with openings where the jacks are. Draw only the housing: each jack's model draws its own opening,
coloured ring and contacts.
