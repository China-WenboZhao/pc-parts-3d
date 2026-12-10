# rj45-dual-usb-a-stack-housing@1: housing of an RJ45 over two USB Type-A stack, outline only

**What it is.** The shared body and shield of an RJ45 jack stacked above two USB Type-A receptacles at the rear
panel, right angle, facing out along the board plane (insertionAxis +z). Each port is its own interface (rj45-jack@1
and usb-a-receptacle@1), placed inside this housing; the housing itself has no contacts: matingRole mount, gender
unknown. Such combo housings usually hold the jack's magnetics too; that is not known here.

**Outline only, a recorded last resort.** The housing's maker and part number are not known, and no drawing was
found (outlineOnly.drawingSearch: the single TE RJ45 jack and the Molex Type-A stack, neither of which is this combo,
and web searches with no results). The standard cites no source and gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the housing centre, at mid-height above the board; +z out through the rear panel, +y up.

**Modelling the job housing.** Draw the housing body and its front shield only from this board's photo_measure
records, centred on the frame origin, with openings where the ports are. Draw only the housing: each port's model
draws its own cavity and contacts.
