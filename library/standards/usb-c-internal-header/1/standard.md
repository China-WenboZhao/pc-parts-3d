# usb-c-internal-header@1: USB Type-C front panel internal connector, 20 positions, outline only

**What it is.** The vertical board connector that a case's front panel USB Type-C cable plugs into from above
(insertionAxis +y). Makers and boards sell it as the USB 3.1 or 3.2 (Gen 1 or Gen 2) "Type-E" connector, Key-A. It
carries one Type-C port: both SuperSpeed lane pairs, D+/D-, CC1/CC2, SBU1/SBU2, VBUS and ground.

**What is sourced.** Only lib:asus-manual-e25799, p. 20, 1.2.1 item 8, the U5G_C7 diagram:
- the contact count, 20: two columns of ten signals, named in standard.json; the diagram does not number them;
- the mating role. The diagram draws a shell around an opening, with both columns of contacts inside the opening,
  along its long walls: the cable's plug goes into it. This standard reads that as matingRole receptacle and gender
  female_contact, as usb-c-receptacle@1 records the Type-C receptacle. It is a reading of a schematic, not a
  dimensioned drawing.

The diagram gives no dimension, no contact numbering and no key. Keying is null (unknown): no source states the
Key-A key's shape or place, so no key landmark can be declared, and nothing checks a U5G_C7 placed turned by 180
degrees.

**Outline only, a recorded last resort.** No drawing of the connector or its cable plug was found.
outlineOnly.drawingSearch records every attempt:
- specifications: the two Intel internal connector documents and the USB-IF Legacy Cable and Connector document,
  all 404 with no Wayback snapshot; the USB 3.2, USB 2.0 and Type-C specifications, which define no internal
  connector; the USB-IF document library, which has no document for "internal connector";
- makers, under the trade name "Type-E": Amphenol's catalogue refused the search (HTTP 403); Foxconn's product
  search and lotes.com.tw did not answer; JAE's search URL is a 404; Molex's product search returned only Type-A
  parts, cordsets and keying option E parts. JPC was not searched: jpc.com.tw is another company's site;
- distributors: the JLCPCB/LCSC parts API lists one "USB 3.1 Type-E Key-A Vertical welding" part (JLCPCB Assembly,
  C9900042963) with no maker part number, datasheet or drawing; seven Octopart searches returned no Type-E part;
- two web searches, with no results.

So the contacts, their pitch, the housing and its key are not modelled, and the standard gives no envelope, mating
face or landmark. An interface implementing it reaches at most T1. Upgrade it with a new version when a drawing is
found.

**Frame.** Origin at the housing centre in the board plane, +y up from the board, insertion along +y.

**Modelling the job housing.** With no model.mjs, part_build sizes a block, labelled estimated, from the job model's
look width (x), depth (z) and height (y), each from this board's photo_mark look marks or labelled unknown. A
model.mjs draws only the housing inside those sizes, centred on the frame origin, and no contacts.
