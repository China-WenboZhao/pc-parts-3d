# pin-header-2p00@1: 2.00 mm vertical pin header, two rows, open

**What it is.** A through-hole board header of square posts on a 2.00 mm grid, two rows in an open plastic strip,
inserted from the top: the Samtec TMM terminal strip (2 mm), -D (double row) body. On a motherboard it carries the
2.0 mm headers, such as the SPI TPM and Thunderbolt (USB4) headers of the ASUS B650E MAX GAMING WIFI W. Which grid a
board's header has is that job's evidence (its own photo look marks), not this standard's. A position may be left
empty, which with the plug's blocked cavity keys the header; the drawing's -XXX option ("SPECIFY POS -XXX AS POS TO
BE OMITTED") is that empty position. The pinout is per instance (pinoutRequired), from the board's manual; the
standard has no static pinout.

**Params.** `rows` 2; `cols` 2 to 25 (the drawing's -01 to -50 positions per row); `missing`, the empty position
(0 for none). The combos are the two this board uses: 2 x 7 with position 11 empty and 2 x 7 with position 14 empty.

**Where the numbers come from.** All from lib:samtec-tmm-mkt1, Samtec TMM-1XX-XX-XX-X-XX-XXX rev AZ, sheet 1 of 2:

- the 2.00 pitch along the row (FIG. 1 side view, .0787 REF [2.00]) and between the rows (-D end view,
  .0787 [2.00]);
- the body length, the number of positions x .07874 [2.00] +.000/-.010 (FIG. 1 top view, critical), so the body
  is 2.00 longer than the outer post span;
- the 3.94 body width of the double row (FIG. 1 top view, .155 REF [3.94]);
- the 1.50 body height (FIG. 1 side view, .0590 REF [1.50]);
- the 3.20 post above the body of the -01 terminal (TABLE 1, POST "A" .126 [3.20], critical);
- the 0.50 square post (FIG. 1 side view, .0197 SQ. POST [.500]).

Tolerances are the drawing's: four places +/-.0020 [.05], three places +/-.005 [.13], and the body length's
+.000/-.010 [.25].

**Frame.** Origin at the housing centre on the board's top surface, +y up (the insertion axis), +x along the
length, +z across it. Pin 1 is at the -x end; the columns advance along +x. The odd positions are at +z and the even
ones at -z, numbered column by column, as pin-header-2p54@1 numbers its two-row headers and as the ASUS manual draws
them (pin 1 at the top right with the pin 1 row at the top of the view), so contacts() returns one segment
(column_major) whose rows step towards -z. Contacts sit at the middle of the exposed post, postAboveHousing / 2 above
the housing top.

**Keying and landmarks.** An empty position is a missing_contact landmark at its grid cell and is stated in the
keying ("position 14 empty"). The open header has no shroud and no key landmark.

**What is not sourced.** The drawing gives six terminal specs (-01 to -06) with posts of 1.65 to 4.00 above the body;
which one a board uses is not stated, so this version draws -01, the 3.20 post, a stated choice. The tails below the
board (TABLE 1 "B") are left out of the envelope; the board's own thickness hides them. The drawing is Samtec's; a
board's 2.00 mm header may come from another maker with the same grid.

**What varies between boards.** The housing colour, the post plating, the post length (terminal spec), which
position is empty and the maker of the part.

**Modelling the job housing.** housing() draws the strip as the node `mating-face`, a box of the housing length by
doubleRowDepth by housingHeight whose top is the mating face; buildCore() draws each post as a contact-tagged box
centred on its contact position. Keep everything inside the envelope.
