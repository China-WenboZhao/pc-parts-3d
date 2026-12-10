# atx-mounting-hole@1: ATX mounting hole

**What it is.** One of the board's chassis mounting holes at the ATX locations A, C, F, G, H, J, K, L and M
(ATX Specification 2.2, section 3.2, Table 2 and Figure 2, pp. 9-10). It is a contactless mount: it has no contacts,
no pinout and no keying.

**Where the numbers come from.** The only dimension is the hole diameter, 0.156 in (3.9624 mm), from the callout
"10X dia. .156 MTG HOLES" in Figure 3, Sample ATX Layout Diagram, p. 12 of lib:atx-specification-2-2. The hole
positions are not part of this standard: the motherboard generator's ATX kind rule places each hole from Figure 3.

**Frame.** Origin at the hole centre on the board's top surface, +y up. The envelope and the mating face are the
same flat square around the hole in the board plane. ATX 2.2 gives no thickness for a particular board (it assumes a
"typical" 0.062 in board in section 3.3.5) and no pad size, so neither is part of the standard.

**What varies between boards.** The plated pad or ring around the hole, its colour and any screw-head keepout
printing. These are board appearance, read from the board's photos, not part of the interface.

**Modelling the job housing.** Draw the hole opening as the node mating-face: a dark disk or square of the hole
diameter at y = 0, inside the envelope. Do not draw a standoff or a screw; they belong to the chassis.
