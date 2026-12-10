# dp-over-hdmi-stack-housing@1: housing of a DisplayPort over HDMI stack, outline only

**What it is.** The shared body and shield of a DisplayPort receptacle stacked above an HDMI Type A receptacle at the
rear panel, right angle, facing out along the board plane (insertionAxis +z). Each port is its own interface
(displayport-receptacle@1 and hdmi-a-receptacle@1), placed inside this housing; the housing itself has no contacts:
matingRole mount, gender unknown.

**Outline only, a recorded last resort.** The housing's maker and part number are not known, and no drawing was
found (outlineOnly.drawingSearch: the single Molex DisplayPort and TE HDMI receptacles, and web searches with no
results). The standard cites no source and gives no envelope, mating face or landmark.

An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is found.

**Frame.** Origin at the housing centre, at mid-height above the board; +z out through the rear panel, +y up.

**Modelling the job housing.** Draw the housing body and its front shield only from this board's photo_measure
records, centred on the frame origin, with openings where the ports are. Draw only the housing: each port's model
draws its own opening, tongue and contacts.
